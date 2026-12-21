# arvore-3d

**[▶ Ver a demonstração](https://pablorenan-dev.github.io/arvore-3d/)** · [English](README.en.md)

Árvore genealógica em 3D para o navegador. Você gira a árvore, clica nos antepassados e vê a ficha de cada um, com história, fotos e fontes. Também tem um fluxograma para quem prefere ver em colunas.

Para usar com a sua família, basta trocar um arquivo: o `familia.json`. Se você já tem a árvore no FamilySearch, no MyHeritage ou no Ancestry, dá para converter o arquivo GEDCOM em `familia.json`.

[![A árvore girando, a ficha de uma pessoa e o fluxograma](docs/demo.gif)](https://pablorenan-dev.github.io/arvore-3d/)

> A família da demonstração é inventada. Clique no GIF ou [abra a demonstração](https://pablorenan-dev.github.io/arvore-3d/) para mexer na árvore.

## O que tem

- **Árvore 3D** (Three.js): cada pessoa é uma copa, e os pais ficam nos galhos de cima.
- **Duas câmeras:** uma segue a pessoa escolhida e a outra anda pelo eixo central do tronco, em primeira pessoa. Galhos que ficam na frente da câmera ficam transparentes.
- **Fluxograma:** as gerações em colunas, com ramos que abrem e fecham.
- **Ficha de cada pessoa:** datas, resumo, história, imagens com legenda, links das fontes, um selo de confiança ("Confirmado em registro", "Data aproximada"...) e uma aba Extra opcional.
- **Busca por nome**, legenda de cores por origem (país ou região), tema claro e escuro e versão para celular.
- **Português e inglês.**
- **Senha opcional:** no Cloudflare, a árvore pode ficar atrás de uma senha, só para a família.
- **Importador de GEDCOM**, sem dependências.

## Começar

### 1. Ver no seu computador

Abrir o `index.html` direto não funciona, porque o navegador bloqueia a leitura do `familia.json`. Rode um servidor simples dentro da pasta `public`:

```bash
cd public
python3 -m http.server 8000
# abra http://localhost:8000
```

### 2. Colocar a sua família

Edite o `public/familia.json` (formato abaixo) ou converta o seu GEDCOM:

```bash
node scripts/gedcom-para-json.js minha-arvore.ged public/familia.json --raiz @I1@ --titulo "Família Silva"
```

| Opção | O que faz |
|---|---|
| `--raiz @I12@` | Quem fica na base da árvore. Sem isso, usa a primeira pessoa do arquivo. |
| `--titulo "..."` | Título no topo da página. |
| `--idioma en` | Tela em inglês. |
| `--esconder-vivos` | Troca nome e datas de quem está vivo por "Pessoa viva". |

O importador pega a raiz e todos os antepassados dela. A origem de cada pessoa sai do país de nascimento, e as anotações (`NOTE`) viram a história da ficha.

### 3. Publicar

**GitHub Pages (pública, de graça):** faça um fork, vá em *Settings → Pages → Source* e escolha *GitHub Actions*. A cada push, o workflow `.github/workflows/pages.yml` publica a pasta `public`.

**Cloudflare Workers (com senha opcional):**

```bash
npx wrangler deploy
# para ligar a senha:
npx wrangler secret put SENHA
npx wrangler secret put SEGREDO   # um texto aleatório e comprido
```

Sem `SENHA`, a árvore abre direto. Com `SENHA`, quem entra no site vê primeiro a tela de login. O login fica válido por 30 dias e aceita no máximo 5 tentativas por minuto.

## Formato do `familia.json`

```json
{
  "titulo": "Família Silva",
  "idioma": "pt",
  "raiz": "ana",
  "origens": {
    "br": { "nome": "Brasil", "cor": "#d9a05f" },
    "it": { "nome": "Itália", "cor": "#d4607e" }
  },
  "pessoas": [
    {
      "id": "ana",
      "nome": "Ana Silva",
      "sexo": "F",
      "nascimento": 1998,
      "vivo": true,
      "origem": "br",
      "pai": "joao",
      "mae": "maria"
    },
    {
      "id": "joao",
      "nome": "João Silva",
      "sexo": "M",
      "nascimento": 1960,
      "morte": 2019,
      "origem": "it",
      "resumo": "Uma ou duas frases que aparecem no topo da ficha.",
      "selo": "Confirmado em registro",
      "fonte": "Certidão de casamento de 1985.",
      "foto": "fotos/joao.webp",
      "fotoCredito": "Acervo da família",
      "historia": ["Primeiro parágrafo.", "Segundo parágrafo."],
      "imagens": [{ "arquivo": "imagens/carta.jpg", "legenda": "Carta de 1931", "credito": "Acervo da família" }],
      "links": [{ "titulo": "Registro no FamilySearch", "url": "https://www.familysearch.org/" }],
      "extras": [{ "titulo": "O irmão que ficou", "texto": ["..."], "imagens": [] }]
    }
  ],
  "linhaDoTempo": { "titulo": "Como eles chegaram aqui", "texto": "...", "itens": [{ "ano": "1888", "titulo": "...", "texto": "..." }] },
  "notas": { "titulo": "Pesquisas em aberto", "itens": [{ "titulo": "...", "texto": "..." }] },
  "fontes": { "titulo": "Fontes", "itens": [{ "titulo": "...", "url": "https://..." }] }
}
```

- Só `id` e `nome` são obrigatórios. Todo o resto é opcional.
- `pai` e `mae` apontam para o `id` de outra pessoa. A árvore começa na `raiz` e sobe pelos pais.
- O papel de cada pessoa (Pai, Avó, Bisavô...) é calculado pela geração e pelo `sexo` (`"M"` ou `"F"`). Para escrever outro, use `"papel": "Bisavô · imigrante"`.
- `nascimento` e `morte` aceitam `1888` ou `"1888-05-12"`. A tela mostra só o ano.
- As fotos ficam em `public/fotos/` e as outras imagens em `public/imagens/`. Use caminhos relativos ou endereços `https://`.
- Se a foto não abrir, a pessoa continua com as iniciais.
- `linhaDoTempo`, `notas` e `fontes` são as seções embaixo da árvore. Elas só aparecem se existirem no arquivo.
- **Idioma:** `"idioma": "en"` deixa a tela em inglês. Com `?lang=en` no endereço, a página tenta primeiro um `familia.en.json`, que é uma versão traduzida e opcional.

## Privacidade

- Antes de publicar, pense nas pessoas vivas: nome completo, data de nascimento e foto de gente viva ficam públicos no GitHub Pages.
- Use `--esconder-vivos` no importador, ou publique no Cloudflare com senha.
- O `robots.txt` e as tags da página pedem para os buscadores não indexarem o site.

## Arquivos

```
public/
  index.html        a árvore (3D, fluxograma, ficha); lê o familia.json
  familia.json      os dados da família
  familia.en.json   versão em inglês (opcional)
  login.html        tela de senha (só usada no Cloudflare com SENHA)
  fotos/  imagens/
src/index.js        Worker do Cloudflare: senha opcional, sessão assinada e limite de tentativas
scripts/gedcom-para-json.js   importador de GEDCOM
exemplos/exemplo.ged          GEDCOM da família de exemplo, para testar o importador
```

## Licença

MIT
