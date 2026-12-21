// ======== TRAVA DE SENHA DA ÁRVORE (opcional) ========
// Este Worker roda antes de qualquer arquivo da pasta public.
// - Sem o segredo SENHA configurado: a árvore abre direto para qualquer um.
// - Com SENHA (e SEGREDO): quem ainda não entrou só consegue ver a tela de login.
// A senha fica guardada no Cloudflare, nunca aqui no código.

// nome do cookie que guarda a sessão no navegador
const NOME_DO_COOKIE = "arvore_sessao";

// quantos dias a pessoa fica logada antes de ter que digitar a senha de novo
const DIAS_LOGADO = 30;

// arquivos que qualquer um pode abrir, mesmo sem senha
const CAMINHOS_LIBERADOS = ["/login", "/login.html", "/favicon.svg", "/robots.txt"];

// transforma texto em bytes (a criptografia trabalha com bytes)
const codificador = new TextEncoder();

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const caminho = url.pathname;

    // ======== SEM SENHA: ÁRVORE PÚBLICA ========
    if (!env.SENHA) {
      if (caminho === "/api/protegido") {
        return responderJson({ protegido: false });
      }
      // login e sair não fazem sentido sem senha
      if (caminho === "/entrar" || caminho === "/sair" || caminho.startsWith("/login")) {
        return redirecionar(url, "/");
      }
      const arquivoPublico = await env.ASSETS.fetch(request);
      return colocarCabecalhosDeSeguranca(arquivoPublico);
    }

    // tem SENHA mas falta o SEGREDO: melhor travado do que aberto
    if (!env.SEGREDO) {
      return responderTexto("Falta configurar o segredo SEGREDO no Cloudflare (ele assina o login).", 500);
    }

    // a página pergunta isso para saber se mostra o botão Sair
    if (caminho === "/api/protegido") {
      return responderJson({ protegido: true });
    }

    if (caminho === "/entrar") {
      return await entrar(request, env, url);
    }

    if (caminho === "/sair") {
      return sair(url);
    }

    const estaLogado = await verificarSeEstaLogado(request, env);

    if (CAMINHOS_LIBERADOS.includes(caminho)) {
      // quem já entrou e abriu o login vai direto para a árvore
      if (estaLogado && caminho.startsWith("/login")) {
        return redirecionar(url, "/");
      }
      const arquivoLiberado = await env.ASSETS.fetch(request);
      return colocarCabecalhosDeSeguranca(arquivoLiberado);
    }

    if (estaLogado) {
      const arquivo = await env.ASSETS.fetch(request);
      return colocarCabecalhosDeSeguranca(arquivo);
    }

    // não entrou ainda: manda para a tela de login
    return redirecionar(url, "/login");
  }
};

// ======== ENTRAR E SAIR ========

// Confere a senha que veio do formulário de login
async function entrar(request, env, url) {
  if (request.method !== "POST") {
    return redirecionar(url, "/login");
  }

  const podeTentar = await verificarLimiteDeTentativas(request, env);
  if (!podeTentar) {
    return redirecionar(url, "/login?erro=limite");
  }

  let senhaDigitada = "";
  try {
    const formulario = await request.formData();
    const valor = formulario.get("senha");
    if (valor !== null) {
      senhaDigitada = String(valor);
    }
  } catch (error) {
    console.log(error);
  }

  const senhaEstaCerta = await compararSenhas(senhaDigitada, env.SENHA);

  if (!senhaEstaCerta) {
    // espera um pouco antes de responder, para atrapalhar quem fica chutando senhas
    await esperar(1500);
    return redirecionar(url, "/login?erro=1");
  }

  const token = await criarToken(env.SEGREDO);
  const segundosLogado = DIAS_LOGADO * 24 * 60 * 60;
  const cookie = NOME_DO_COOKIE + "=" + token + "; Path=/; Max-Age=" + segundosLogado + "; HttpOnly; Secure; SameSite=Lax";

  return new Response(null, {
    status: 303,
    headers: {
      "Location": url.origin + "/",
      "Set-Cookie": cookie,
      "Cache-Control": "no-store"
    }
  });
}

// Conta as tentativas de senha de cada endereço de internet.
// Passou de 5 em um minuto, bloqueia até o minuto virar.
async function verificarLimiteDeTentativas(request, env) {
  // se o contador não estiver configurado, deixa passar (o atraso de 1,5 s continua valendo)
  if (!env.LIMITE_LOGIN) {
    return true;
  }

  let enderecoDaPessoa = request.headers.get("CF-Connecting-IP");
  if (enderecoDaPessoa === null) {
    enderecoDaPessoa = "desconhecido";
  }

  try {
    const resultado = await env.LIMITE_LOGIN.limit({ key: enderecoDaPessoa });
    return resultado.success;
  } catch (error) {
    console.log(error);
    return true;
  }
}

// Apaga o cookie da sessão e volta para o login
function sair(url) {
  const cookieApagado = NOME_DO_COOKIE + "=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax";

  return new Response(null, {
    status: 303,
    headers: {
      "Location": url.origin + "/login",
      "Set-Cookie": cookieApagado,
      "Cache-Control": "no-store"
    }
  });
}

// ======== SESSÃO ========
// O token tem duas partes separadas por um ponto: a data de validade e a assinatura.
// Ex.: 1797619602000.k3J9xQ... -> só este Worker consegue assinar, porque só ele conhece o SEGREDO.
// Se alguém mudar a data no cookie, a assinatura deixa de bater e o acesso é negado.

// Cria um token novo, válido por DIAS_LOGADO dias
async function criarToken(segredo) {
  const validoAte = Date.now() + DIAS_LOGADO * 24 * 60 * 60 * 1000;
  const textoValidade = String(validoAte);

  const chave = await criarChave(segredo);
  const assinatura = await crypto.subtle.sign("HMAC", chave, codificador.encode(textoValidade));

  return textoValidade + "." + transformarEmBase64Url(assinatura);
}

// Confere se o navegador mandou um token válido e ainda dentro do prazo
async function verificarSeEstaLogado(request, env) {
  const token = pegarCookie(request, NOME_DO_COOKIE);
  if (token === "") {
    return false;
  }

  const posicaoDoPonto = token.indexOf(".");
  if (posicaoDoPonto === -1) {
    return false;
  }

  const textoValidade = token.slice(0, posicaoDoPonto);
  const textoAssinatura = token.slice(posicaoDoPonto + 1);

  // token vencido ou com data estranha
  const validoAte = Number(textoValidade);
  if (isNaN(validoAte) || validoAte < Date.now()) {
    return false;
  }

  try {
    const chave = await criarChave(env.SEGREDO);
    const assinatura = voltarDeBase64Url(textoAssinatura);
    // o verify do Cloudflare compara a assinatura sem vazar informação pelo tempo
    const assinaturaConfere = await crypto.subtle.verify("HMAC", chave, assinatura, codificador.encode(textoValidade));
    return assinaturaConfere;
  } catch (error) {
    console.log(error);
    return false;
  }
}

// Monta a chave HMAC a partir do texto do SEGREDO
async function criarChave(segredo) {
  const chave = await crypto.subtle.importKey(
    "raw",
    codificador.encode(segredo),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
  return chave;
}

// ======== SENHA ========

// Compara as duas senhas sem deixar o tempo de resposta entregar quantas letras a pessoa acertou.
// Primeiro transforma cada senha num resumo SHA-256 (sempre 32 bytes), depois compara os resumos.
async function compararSenhas(senhaDigitada, senhaCerta) {
  const resumoDigitada = new Uint8Array(await crypto.subtle.digest("SHA-256", codificador.encode(senhaDigitada)));
  const resumoCerta = new Uint8Array(await crypto.subtle.digest("SHA-256", codificador.encode(senhaCerta)));

  // o Cloudflare tem uma comparação pronta que demora sempre o mesmo tempo
  if (crypto.subtle.timingSafeEqual) {
    return crypto.subtle.timingSafeEqual(resumoDigitada, resumoCerta);
  }

  // se não tiver, compara byte por byte até o fim, sem parar no primeiro diferente
  let diferenca = 0;
  for (let i = 0; i < resumoDigitada.length; i++) {
    diferenca = diferenca | (resumoDigitada[i] ^ resumoCerta[i]);
  }
  return diferenca === 0;
}

// ======== AJUDANTES ========

// Procura um cookie pelo nome no cabeçalho do navegador
// Ex.: "tema=escuro; arvore_sessao=123.abc" -> "123.abc"
function pegarCookie(request, nome) {
  const cabecalho = request.headers.get("Cookie");
  if (cabecalho === null) {
    return "";
  }

  const partes = cabecalho.split(";");
  for (let i = 0; i < partes.length; i++) {
    const parte = partes[i].trim();
    if (parte.startsWith(nome + "=")) {
      return parte.slice(nome.length + 1);
    }
  }
  return "";
}

// Transforma os bytes da assinatura em texto que pode ir num cookie
// (base64 trocando + por -, / por _ e tirando os =)
function transformarEmBase64Url(buffer) {
  const bytes = new Uint8Array(buffer);
  let texto = "";
  for (let i = 0; i < bytes.length; i++) {
    texto = texto + String.fromCharCode(bytes[i]);
  }

  let base64 = btoa(texto);
  base64 = base64.replaceAll("+", "-");
  base64 = base64.replaceAll("/", "_");
  base64 = base64.replaceAll("=", "");
  return base64;
}

// Faz o caminho contrário: texto do cookie -> bytes da assinatura
function voltarDeBase64Url(texto) {
  let base64 = texto.replaceAll("-", "+");
  base64 = base64.replaceAll("_", "/");
  while (base64.length % 4 !== 0) {
    base64 = base64 + "=";
  }

  const binario = atob(base64);
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) {
    bytes[i] = binario.charCodeAt(i);
  }
  return bytes;
}

// Coloca cabeçalhos que impedem cache, indexação no Google e a página dentro de outros sites
function colocarCabecalhosDeSeguranca(resposta) {
  const novaResposta = new Response(resposta.body, resposta);
  novaResposta.headers.set("Cache-Control", "private, no-store");
  novaResposta.headers.set("X-Robots-Tag", "noindex, nofollow");
  novaResposta.headers.set("X-Frame-Options", "DENY");
  novaResposta.headers.set("X-Content-Type-Options", "nosniff");
  novaResposta.headers.set("Referrer-Policy", "no-referrer");
  return novaResposta;
}

// Manda o navegador para outro endereço do site
function redirecionar(url, destino) {
  return new Response(null, {
    status: 303,
    headers: {
      "Location": url.origin + destino,
      "Cache-Control": "no-store"
    }
  });
}

// Resposta simples só com texto
function responderTexto(texto, status) {
  return new Response(texto, {
    status: status,
    headers: { "Content-Type": "text/plain; charset=utf-8" }
  });
}

// Resposta em JSON
function responderJson(corpo) {
  return colocarCabecalhosDeSeguranca(new Response(JSON.stringify(corpo), {
    headers: { "Content-Type": "application/json; charset=utf-8" }
  }));
}

// Espera alguns milissegundos
function esperar(milissegundos) {
  return new Promise(function (resolve) {
    setTimeout(resolve, milissegundos);
  });
}
