# Working on the family recipe book

Notes for AI coding agents (and anyone else) picking up this repo. Read this first, then the
[README](README.org) for setup and the [decision records](docs/decisions/README.org) for why
things are built the way they are. Don't repeat what those say here; link to them.

## What this is

A recipe book for Kyle's family: a static site on GitHub Pages (`index.html`, `app.js`,
`style.css`, no framework, no build step), with a Google Sheet as the database and a Google Apps
Script web app (`Code.gs`) as the API, behind a shared family password. Family members are not
technical and **must never need GitHub or anything beyond the website** (decision 0001). Only Kyle
maintains the repo.

## Before you start

- **Kyle edits files himself between sessions.** Run `git status` and `git log --oneline -10` first,
  and treat what's on disk as current, not what an earlier session wrote.
- Check [docs/ROADMAP.org](docs/ROADMAP.org) for agreed next features and ideas.

## Commands

```sh
npm test                       # all tests (jsdom site tests + Code.gs backend tests), about 2 s
python3 -m http.server 8000    # local preview at http://localhost:8000; always uses the TEST backend
npm run deploy:test            # push Code.gs to the test Apps Script and redeploy (same URL)
npm run deploy:prod            # same for the real one; asks for confirmation
```

## Rules

- **Never touch the real backend or Sheet without Kyle's explicit go-ahead.** That includes
  `npm run deploy:prod`, requests to `PROD_API_URL`, and anything that writes data.
  `deploy:test` is fine when a backend change needs checking.
- **Check visual changes in a real browser, with fake data.** Install Playwright in a temp folder
  (it isn't a repo dependency), serve the files through `page.route`, and answer every
  `https://script.google.com/**` request with fake JSON, so no screenshot run ever reaches either
  Apps Script. Check a wide window (about 1440px), a laptop (about 1100px) and a phone (390px).
  Clean up the temp folder afterwards.
- **Keep tests passing, and add tests with features.** When adding or changing a backend action,
  update `Code.gs`, the fake backend in `tests/helpers.js` (same response shape) and the tests on
  both sides.
- **Record real decisions as a new ADR** in `docs/decisions/` (copy `template.org`, next number, add it
  to the index) only when a choice touches the Sheet or backend, or is hard to reverse (a data
  format, a dependency, who can do what). How something looks or behaves on the page doesn't need
  one, even for a new feature: explain it in a code comment and the ROADMAP "Done" entry. A new
  record starts as **Proposed**; while the work is uncommitted, revise it freely as the feature
  changes rather than stacking up new records.
  Mark it **Accepted** in the commit that ships the work. If you find a Proposed record whose work
  is already committed, ask Kyle before changing it. Don't rewrite an Accepted record: write a new
  one and mark the old one as changed or superseded.
- **Update `docs/ROADMAP.org`:** add finished work to "Done" (newest first, with the date) and move
  items out of "Next up" when built.
- **When Sheet columns change:** add them at the end only (the code reads by position; old rows must
  keep working), update the README's column table, and remind Kyle to run `setupSheets` once in each
  Apps Script editor after deploying.
- Don't commit or push unless Kyle asks.

## Code conventions

- Match the surrounding code: plain DOM JavaScript, a small `state` object, HTML built with
  template strings, and **everything from the Sheet passed through `escapeHtml`**. Only
  `http(s)` links become `href`/`src` (`isWebUrl`).
- Pages are hash routes (`#/`, `#/favorites`, `#/want-to-try`, `#/recipe/<id>`, `#/new`, `#/edit/<id>`) so the phone's back button works.
  The list pages take picked tags as `?tags=fancy,weeknight` (`#/favorites?tags=fancy`).
- `Code.gs` runs on Apps Script's V8 runtime: keep to the style already there (`function`, `const`,
  no `?.` or `??`, which haven't been verified on Apps Script). Write rows with `writeRow` /
  `appendTextRow`, which store everything as plain text. Otherwise Sheets turns `4/6` into a date
  and `- 2 eggs` or `=…` into a formula.
- Ingredients and steps are one item per line; a line ending in `:` is a heading (decision 0004).
  Line notes attach by position plus text (decision 0005).

## Design conventions

See decisions 0003 and 0006 for the reasoning.

- Typography follows Butterick's *Practical Typography*: Source Serif 4, about 20px body (18px on
  phones), line height 1.4, single column about 38rem wide, curly quotes and apostrophes (’ “ ”)
  in all copy.
- Colors are CSS variables at the top of `style.css`: cream paper, near-black ink, terracotta accent,
  and blue-black `--ink-pen` for handwriting. Add new colors there.
- Caveat (handwriting) is for line notes in the margin only; controls stay in the print font.
- The chef robot logos (`chef-bot*.svg`) share a 66×80 grid and swap in the header (normal, happy
  on hover, thinking while loading), so new poses must use the same grid and size.

## Known gotchas

- **Stale CSS on localhost:** `python3 -m http.server` lets browsers cache old files, so a page can
  load new HTML with old CSS. Hard refresh (Cmd+Shift+R) before assuming a bug.
- **Test dates:** use noon UTC timestamps in test data; midnight UTC shows as the previous day in
  US time zones.
- **clasp needs absolute paths** (`-P /abs/path/.clasp-test.json`) and refuses symlinked folders.
  macOS's temp folder is one, so resolve it with `fs.realpathSync`. `.claspignore` limits uploads
  to `Code.gs` and `appsscript.json`; never loosen it, or the site and tests get pushed into Apps Script.
- **Recipe import:** some big sites (Allrecipes, Serious Eats, Cloudflare-protected blogs) block
  automated requests. Don't try to get around site blocking; the app falls back to manual entry
  (decision 0002).
