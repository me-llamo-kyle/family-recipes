# 0001. Static site on GitHub Pages with a Google Sheets backend

- **Status:** Accepted
- **Date:** 2026-12-09

## Context

We want a very simple recipe book for the family, hosted on GitHub Pages. Requirements:

- **A shared password.** It doesn't need to be bank-grade, but the recipes shouldn't be readable
  by anyone who stumbles on the site or the repo.
- **Non-technical family members must be able to add recipes and leave notes from the website,
  without GitHub accounts.** They sign in once on their device and never see anything else.
- Little to maintain: no servers to keep running, no build step, free.

GitHub Pages only serves static files, and on a free plan the site (and the repo behind it) is public.

## Decision

Reuse the setup from the family book club (`~/code/book-club`), which already works for the family:

- **Site:** plain `index.html` + `app.js` + `style.css` on GitHub Pages. No framework, no build.
- **Data:** a Google Sheet (`Recipes` and `Notes` tabs) owned by Kyle.
- **API:** a Google Apps Script web app attached to the Sheet (`Code.gs`), deployed as
  *Execute as: Me*, *Who has access: Anyone*. The site talks to it with `fetch`.
- **Password:** every request carries the shared password, and the script checks it against the
  `ACCESS_KEY` script property (not in the repo). The site stores it, plus the person's name, in
  `localStorage`, so each device signs in once.
- **Identity:** your name is whatever you typed at sign-in. You can edit or delete only notes
  under your name. Anyone can edit any recipe.

## Alternatives considered

- **Jekyll with recipes as Markdown files in the repo.** Simplest to host, but adding a note means
  committing to GitHub, which rules out non-technical family. A public repo also exposes every recipe.
- **StatiCrypt (password-encrypted static pages) + a private source repo.** Real encryption, but
  still read-only for anyone without GitHub access.
- **A self-hosted recipe app (Mealie, Tandoor).** Has everything built in, but needs a server
  that someone has to run, update and pay for.

## Consequences

- The repo holds only code, so it can be public. Without the password, the API returns nothing.
- The "security" is a shared password and an honor-system name. Anyone with the password can sign
  in as anyone, and can edit any recipe. That's acceptable for family.
- The password sits in `localStorage` on each device. Changing it means updating the script
  property and telling everyone.
- Edits are last-write-wins. If two people edit the same recipe at the same moment, one edit is lost.
- `Code.gs` isn't deployed by GitHub. It's pasted into the Apps Script editor by hand, as with the
  book club (see README).
- Apps Script is slow-ish (about 1–2 s per request) and has daily quotas far above what a family uses.
- Kyle can always fix data directly in the Sheet, and the Sheet doubles as a backup and export.
