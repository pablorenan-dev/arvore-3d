// ======== GEDCOM -> familia.json ========
// Converte o arquivo .ged que o FamilySearch, MyHeritage, Ancestry, Gramps etc. exportam
// no familia.json que a árvore lê.
//
// Uso:
//   node scripts/gedcom-para-json.js minha-arvore.ged public/familia.json
//   node scripts/gedcom-para-json.js minha-arvore.ged public/familia.json --raiz @I12@ --titulo "Família Silva"
//
// Opções:
//   --raiz @I12@        quem fica na base da árvore (o "Você"). Sem isso, usa a primeira pessoa do arquivo.
//   --titulo "..."      título que aparece no topo da página
//   --idioma pt|en      idioma da tela (padrão: pt)
//   --esconder-vivos    troca nome e datas de quem está vivo por "Pessoa viva" (bom para deixar o site público)
//
// Só entram a raiz e os antepassados dela (pais, avós, bisavós...). Irmãos, tios e primos ficam de fora,
// porque a árvore mostra só a linha direta.

const fs = require("fs");

// ======== LER OS ARGUMENTOS ========
function lerArgumentos() {
  const argumentos = process.argv.slice(2);
  const opcoes = { entrada: "", saida: "", raiz: "", titulo: "", idioma: "pt", esconderVivos: false };
  const soltos = [];
  for (let i = 0; i < argumentos.length; i++) {
    const argumento = argumentos[i];
    if (argumento === "--raiz") {
      opcoes.raiz = argumentos[i + 1] || "";
      i++;
    } else if (argumento === "--titulo") {
      opcoes.titulo = argumentos[i + 1] || "";
      i++;
    } else if (argumento === "--idioma") {
      opcoes.idioma = argumentos[i + 1] || "pt";
      i++;
    } else if (argumento === "--esconder-vivos") {
      opcoes.esconderVivos = true;
    } else {
      soltos.push(argumento);
    }
  }
  opcoes.entrada = soltos[0] || "";
  opcoes.saida = soltos[1] || "familia.json";
  return opcoes;
}

// ======== LER AS LINHAS DO GEDCOM ========
// Cada linha do GEDCOM tem: nível, (às vezes) um id entre @, a etiqueta e o valor.
// Ex.: "0 @I1@ INDI"   -> nível 0, id @I1@, etiqueta INDI
//      "1 NAME Ana /Silva/" -> nível 1, etiqueta NAME, valor "Ana /Silva/"
function lerLinha(linha) {
  const partes = linha.trim().split(" ");
  const nivel = Number(partes[0]);
  let posicao = 1;
  let id = "";
  if (partes[1] && partes[1].startsWith("@") && partes[1].endsWith("@") && partes.length >= 3) {
    id = partes[1];
    posicao = 2;
  }
  const etiqueta = (partes[posicao] || "").toUpperCase();
  const valor = partes.slice(posicao + 1).join(" ");
  return { nivel: nivel, id: id, etiqueta: etiqueta, valor: valor, filhos: [] };
}

// Monta os registros em forma de árvore: cada linha vira filha da linha de nível acima
function lerRegistros(texto) {
  // tira o BOM do começo, se tiver
  if (texto.charCodeAt(0) === 0xfeff) {
    texto = texto.slice(1);
  }
  const linhas = texto.split(/\r\n|\r|\n/);
  const registros = [];
  const pilha = [];
  for (const linhaCrua of linhas) {
    if (linhaCrua.trim() === "") {
      continue;
    }
    const linha = lerLinha(linhaCrua);
    if (isNaN(linha.nivel)) {
      continue;
    }
    // CONT = continua em linha nova; CONC = continua na mesma linha
    if (linha.etiqueta === "CONT" || linha.etiqueta === "CONC") {
      const dono = pilha[linha.nivel - 1];
      if (dono) {
        dono.valor += (linha.etiqueta === "CONT" ? "\n" : "") + linha.valor;
      }
      continue;
    }
    pilha[linha.nivel] = linha;
    pilha.length = linha.nivel + 1;
    if (linha.nivel === 0) {
      registros.push(linha);
    } else if (pilha[linha.nivel - 1]) {
      pilha[linha.nivel - 1].filhos.push(linha);
    }
  }
  return registros;
}

// ======== AJUDANTES ========

// primeiro filho com essa etiqueta (ou null)
function filho(registro, etiqueta) {
  for (const item of registro.filhos) {
    if (item.etiqueta === etiqueta) {
      return item;
    }
  }
  return null;
}

// todos os filhos com essa etiqueta
function filhos(registro, etiqueta) {
  return registro.filhos.filter(function (item) {
    return item.etiqueta === etiqueta;
  });
}

// "1 MAR 1888", "ABT 1888", "BET 1880 AND 1890" -> 1888 / 1888 / 1880 (o primeiro ano de 4 dígitos)
function anoDaData(data) {
  if (!data) {
    return 0;
  }
  const encontrado = data.match(/\d{4}/);
  if (!encontrado) {
    return 0;
  }
  return Number(encontrado[0]);
}

// "Ana /Silva/" -> "Ana Silva"
function limparNome(nome) {
  return nome.replaceAll("/", " ").replace(/\s+/g, " ").trim();
}

// "Porto Alegre, Rio Grande do Sul, Brasil" -> "Brasil"
function paisDoLugar(lugar) {
  if (!lugar) {
    return "";
  }
  const partes = lugar.split(",");
  return partes[partes.length - 1].trim();
}

// "Itália" -> "italia" (chave da origem no familia.json)
function chaveDoPais(pais) {
  return pais.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
}

// cores para as origens, na ordem em que aparecem
const CORES = ["#d9a05f", "#5fa8d3", "#d4607e", "#4f9e74", "#8d78b8", "#d6a62f", "#5fb3b3", "#c97b4a", "#9aa65b", "#b86fa8"];

// ======== CONVERTER ========
function converter(opcoes) {
  const texto = fs.readFileSync(opcoes.entrada, "utf8");
  const registros = lerRegistros(texto);

  const pessoas = new Map();
  const familias = new Map();
  const notas = new Map();
  const fontes = new Map();
  const ordemDasPessoas = [];
  for (const registro of registros) {
    if (registro.etiqueta === "INDI") {
      pessoas.set(registro.id, registro);
      ordemDasPessoas.push(registro.id);
    } else if (registro.etiqueta === "FAM") {
      familias.set(registro.id, registro);
    } else if (registro.etiqueta === "NOTE") {
      notas.set(registro.id, registro.valor);
    } else if (registro.etiqueta === "SOUR") {
      const titulo = filho(registro, "TITL");
      fontes.set(registro.id, titulo ? titulo.valor : "");
    }
  }
  if (pessoas.size === 0) {
    throw new Error("Não achei nenhuma pessoa (INDI) no arquivo.");
  }

  let idDaRaiz = opcoes.raiz || ordemDasPessoas[0];
  if (!idDaRaiz.startsWith("@")) {
    idDaRaiz = "@" + idDaRaiz + "@";
  }
  if (!pessoas.has(idDaRaiz)) {
    throw new Error("Não achei a pessoa " + idDaRaiz + " no arquivo. Confira o id (ex.: @I12@).");
  }

  // pai e mãe de uma pessoa, pela família em que ela é filha (FAMC)
  function paisDe(registro) {
    const famc = filho(registro, "FAMC");
    if (!famc) {
      return { pai: "", mae: "" };
    }
    const familia = familias.get(famc.valor);
    if (!familia) {
      return { pai: "", mae: "" };
    }
    const marido = filho(familia, "HUSB");
    const esposa = filho(familia, "WIFE");
    return { pai: marido ? marido.valor : "", mae: esposa ? esposa.valor : "" };
  }

  // sobe da raiz pelos pais, guardando só quem é antepassado
  const escolhidos = [];
  const visitados = new Set();
  const fila = [idDaRaiz];
  while (fila.length) {
    const id = fila.shift();
    if (visitados.has(id) || !pessoas.has(id)) {
      continue;
    }
    visitados.add(id);
    escolhidos.push(id);
    const pais = paisDe(pessoas.get(id));
    if (pais.pai) {
      fila.push(pais.pai);
    }
    if (pais.mae) {
      fila.push(pais.mae);
    }
  }

  const anoAtual = new Date().getFullYear();
  const origens = {};
  let corDaVez = 0;
  const lista = [];

  for (const id of escolhidos) {
    const registro = pessoas.get(id);
    const nome = filho(registro, "NAME");
    const sexo = filho(registro, "SEX");
    const nascimento = filho(registro, "BIRT") || filho(registro, "CHR") || filho(registro, "BAPM");
    const morte = filho(registro, "DEAT") || filho(registro, "BURI");
    const dataNascimento = nascimento ? filho(nascimento, "DATE") : null;
    const lugarNascimento = nascimento ? filho(nascimento, "PLAC") : null;
    const dataMorte = morte ? filho(morte, "DATE") : null;
    const anoNascimento = anoDaData(dataNascimento ? dataNascimento.valor : "");
    const anoMorte = anoDaData(dataMorte ? dataMorte.valor : "");

    // sem registro de morte e nascido há menos de 100 anos: provavelmente vivo
    const vivo = !morte && (anoNascimento === 0 || anoNascimento > anoAtual - 100);

    const pessoa = { id: id.replaceAll("@", "") };
    pessoa.nome = nome ? limparNome(nome.valor) : "?";
    if (sexo && (sexo.valor === "M" || sexo.valor === "F")) {
      pessoa.sexo = sexo.valor;
    }
    if (anoNascimento) {
      pessoa.nascimento = anoNascimento;
    }
    if (anoMorte) {
      pessoa.morte = anoMorte;
    }
    if (vivo) {
      pessoa.vivo = true;
    }

    // origem pelo país de nascimento
    const pais = paisDoLugar(lugarNascimento ? lugarNascimento.valor : "");
    const chave = chaveDoPais(pais);
    if (chave) {
      if (!origens[chave]) {
        origens[chave] = { nome: pais, cor: CORES[corDaVez % CORES.length] };
        corDaVez++;
      }
      pessoa.origem = chave;
    }

    const pais2 = paisDe(registro);
    if (pais2.pai && visitados.has(pais2.pai)) {
      pessoa.pai = pais2.pai.replaceAll("@", "");
    }
    if (pais2.mae && visitados.has(pais2.mae)) {
      pessoa.mae = pais2.mae.replaceAll("@", "");
    }

    // lugar de nascimento e anotações viram o resumo
    const partesDoResumo = [];
    if (lugarNascimento && lugarNascimento.valor) {
      partesDoResumo.push((opcoes.idioma === "en" ? "Born in " : "Nasceu em ") + lugarNascimento.valor + ".");
    }
    const historia = [];
    for (const nota of filhos(registro, "NOTE")) {
      let textoDaNota = nota.valor;
      if (textoDaNota.startsWith("@") && notas.has(textoDaNota)) {
        textoDaNota = notas.get(textoDaNota);
      }
      textoDaNota.split("\n").forEach(function (paragrafo) {
        if (paragrafo.trim()) {
          historia.push(paragrafo.trim());
        }
      });
    }
    if (partesDoResumo.length) {
      pessoa.resumo = partesDoResumo.join(" ");
    }
    if (historia.length) {
      pessoa.historia = historia;
    }

    // fontes citadas na pessoa
    const titulosDasFontes = [];
    for (const fonte of filhos(registro, "SOUR")) {
      const titulo = fonte.valor.startsWith("@") ? fontes.get(fonte.valor) : fonte.valor;
      if (titulo && !titulosDasFontes.includes(titulo)) {
        titulosDasFontes.push(titulo);
      }
    }
    if (titulosDasFontes.length) {
      pessoa.fonte = titulosDasFontes.join(" + ");
    }

    // vivos escondidos: só fica o elo da árvore
    if (vivo && opcoes.esconderVivos) {
      pessoa.nome = opcoes.idioma === "en" ? "Living person" : "Pessoa viva";
      delete pessoa.nascimento;
      delete pessoa.resumo;
      delete pessoa.historia;
      delete pessoa.fonte;
    }

    lista.push(pessoa);
  }

  return {
    titulo: opcoes.titulo || (opcoes.idioma === "en" ? "Family tree" : "Árvore da família"),
    idioma: opcoes.idioma === "en" ? "en" : "pt",
    raiz: idDaRaiz.replaceAll("@", ""),
    origens: origens,
    pessoas: lista
  };
}

// ======== RODAR ========
const opcoes = lerArgumentos();
if (!opcoes.entrada) {
  console.log("Uso: node scripts/gedcom-para-json.js minha-arvore.ged public/familia.json [--raiz @I12@] [--titulo \"Família Silva\"] [--idioma pt|en] [--esconder-vivos]");
  process.exit(1);
}
try {
  const dados = converter(opcoes);
  fs.writeFileSync(opcoes.saida, JSON.stringify(dados, null, 2) + "\n", "utf8");
  console.log("Pronto: " + dados.pessoas.length + " pessoas em " + opcoes.saida);
} catch (error) {
  console.log("Erro: " + error.message);
  process.exit(1);
}
