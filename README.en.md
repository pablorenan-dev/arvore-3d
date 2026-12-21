# arvore-3d

**[▶ Live demo](https://pablorenan-dev.github.io/arvore-3d/?lang=en)** · [Português](README.md)

A 3D family tree for the browser. Rotate the tree, click an ancestor and read their profile, with their story, photos and sources. A chart view is also available if you prefer columns.

To use it for your own family, replace one file: `familia.json`. If your tree is on FamilySearch, MyHeritage or Ancestry, you can convert its GEDCOM export.

[![The tree rotating, a person's profile and the chart view](docs/demo.gif)](https://pablorenan-dev.github.io/arvore-3d/?lang=en)

> The demo family is made up. Click the GIF or [open the demo](https://pablorenan-dev.github.io/arvore-3d/?lang=en) to try the tree.

## Features

- **3D tree** (Three.js): each person is a crown of leaves, with their parents on the branches above.
- **Two cameras:** one follows the selected person, the other moves along the trunk's center axis in first person. Branches in front of the camera turn see-through.
- **Chart view:** one column per generation, with collapsible branches.
- **Profiles:** dates, summary, story, captioned images, source links, a confidence badge ("Confirmed in a record", "Approximate date"...) and an optional Extra tab.
- **Name search**, color legend by origin (country or region), light and dark themes, and a mobile layout.
- **Portuguese and English.**
- **Optional password:** on Cloudflare, you can lock the tree so only your family sees it.
- **GEDCOM importer** with no dependencies.

## Getting started

### 1. Run it locally

Opening `index.html` straight from disk does not work, because the browser blocks reading `familia.json`. Run a simple server inside `public`:

```bash
cd public
python3 -m http.server 8000
# open http://localhost:8000
```

### 2. Add your family

Edit `public/familia.json` (format below) or convert your GEDCOM file:

```bash
node scripts/gedcom-para-json.js my-tree.ged public/familia.json --raiz @I1@ --titulo "The Smith family" --idioma en
```

| Option | What it does |
|---|---|
| `--raiz @I12@` | The person at the base of the tree. Defaults to the first person in the file. |
| `--titulo "..."` | Title at the top of the page. |
| `--idioma en` | English interface. |
| `--esconder-vivos` | Replaces the name and dates of living people with "Living person". |

The importer takes the root person and all of their ancestors. Each person's origin comes from their country of birth, and `NOTE` records become the profile's story.

### 3. Publish

**GitHub Pages (public, free):** fork the repo, go to *Settings → Pages → Source* and pick *GitHub Actions*. On every push, `.github/workflows/pages.yml` publishes the `public` folder.

**Cloudflare Workers (optional password):**

```bash
npx wrangler deploy
# to turn the password on:
npx wrangler secret put SENHA
npx wrangler secret put SEGREDO   # a long random string
```

Without `SENHA`, the tree is public. With `SENHA`, visitors see a login screen first. A login lasts 30 days, and there is a limit of 5 attempts per minute.

## `familia.json` format

The field names are in Portuguese. Here is what they mean:

| Field | Meaning |
|---|---|
| `titulo` | Page title |
| `idioma` | Interface language: `"pt"` or `"en"` |
| `raiz` | `id` of the person at the base of the tree |
| `origens` | Legend entries: `{ "it": { "nome": "Italy", "cor": "#d4607e" } }` |
| `pessoas` | The list of people |
| `id`, `nome`, `sexo` | Id, full name, `"M"` or `"F"` |
| `nascimento`, `morte`, `vivo` | Birth year, death year, `true` if living |
| `origem` | A key from `origens` |
| `pai`, `mae` | `id` of the father and of the mother |
| `resumo` | Short summary at the top of the profile |
| `selo` | Confidence badge text |
| `fonte` | Source text |
| `foto`, `fotoCredito` | Portrait path and credit |
| `historia` | Story paragraphs (a list of strings) |
| `imagens` | `[{ "arquivo": "images/letter.jpg", "legenda": "caption", "credito": "credit" }]` |
| `links` | `[{ "titulo": "title", "url": "https://..." }]` |
| `extras` | Extra tab: `[{ "titulo": "...", "texto": ["..."], "imagens": [] }]` |
| `papel` | Overrides the computed role ("Grandmother"...) |
| `linhaDoTempo`, `notas`, `fontes` | The sections below the tree: timeline, open questions, sources |

See [README.md](README.md) for a full example, or check `public/familia.en.json`.

- Only `id` and `nome` are required.
- With `?lang=en` in the address, the page first tries to load `familia.en.json`, which is an optional translated copy.

## Privacy

- Before you publish, think about living people: their full names, birth dates and photos become public on GitHub Pages.
- Use `--esconder-vivos`, or publish on Cloudflare with a password.
- `robots.txt` and the page's meta tags ask search engines not to index the site.

## License

MIT
