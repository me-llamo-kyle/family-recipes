# 0002. Import recipes from links in Apps Script, using schema.org data

- **Status:** Accepted
- **Date:** 2026-12-09

## Context

Most new recipes will come from websites. Copying ingredients and steps by hand is tedious, and
recipe pages are buried in ads and stories. A browser page can't read another site's HTML
(cross-origin restrictions), so the site itself can't fetch a recipe page.

Nearly every recipe site publishes the recipe as schema.org `Recipe` JSON-LD
(`<script type="application/ld+json">`), because Google uses it for recipe search results.

## Decision

- The site sends the link to the backend (`importRecipe`). Apps Script fetches the page with
  `UrlFetchApp`, which has no cross-origin restriction.
- `Code.gs` finds the `Recipe` object in the JSON-LD (top level, arrays, `@graph`, `mainEntity`)
  and converts it to our fields: title, servings, a readable time ("Prep 30 min, Cook 1 hr"),
  ingredients and steps one per line (with `HowToSection` names as `Name:` headings, see 0004),
  description, photo link and source link.
- If there's no recipe data, it falls back to the page's `og:title`, description and preview image
  and says the ingredients and steps are missing. Bot-check pages ("Just a moment...") are not
  mistaken for recipes.
- Import **only fills in the form**. Nothing is saved until the person checks it and presses Save.
- `recipeCategory` is **not** imported. Sites use labels like "Main Course" or "Chocolate Chip
  Cookie", and the family's own categories stay tidier if people pick them.
- The site warns if the link is already in the book (ignoring `www.`, `http`/`https`, `utm_`
  tracking parameters and trailing slashes).

## Alternatives considered

- **Bookmarklet** that reads the JSON-LD in the person's own browser. It works on sites that block
  servers, but bookmarklets are awkward to install, especially on phones. Kept as a fallback idea
  (see ROADMAP).
- **A public CORS proxy.** It would send family traffic through a stranger's server, and those
  proxies come and go.
- **Scraping visible HTML.** Every site's layout differs, and the scrapers break when layouts change.

## Consequences

- Works on most recipe sites with no work per site. Checked on 2026-12-09 against downloaded pages
  from BBC Good Food, King Arthur Baking and NYT Cooking, and against fixtures in
  `tests/fixtures/` covering the WordPress recipe-plugin format.
- **Some big sites block automated requests.** Allrecipes, Serious Eats, Simply Recipes
  (Dotdash Meredith) and Budget Bytes (Cloudflare) refused a plain download during testing. We don't
  know yet whether they also refuse Google's servers. When they do, the person sees "That website
  wouldn't share the page" and types or pastes the recipe in. If this turns out to be common, build
  the bookmarklet.
- Photos are linked from the source site, not copied. If the site moves or blocks the image, the
  recipe page simply hides it.
- The first deploy after adding this code asks for one more Google permission ("connect to an
  external service").
