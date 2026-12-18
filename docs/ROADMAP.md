# Roadmap

Ideas and plans. When something here gets built and involves a real choice, record the choice in
[`decisions/`](decisions/README.md) and move the item to "Done".

## Next up

Agreed ideas, not built yet:

- **One note per person per line,** if decision 0007 works out. The site already behaves this way
  (writing on a line changes your note there); what's left is the data: older notes hidden by 0007
  need sorting out in the Sheet (keep each person's latest), and `addNote` could refuse a second one.
- **Ratings or "made it" counts.** Let people mark that they cooked a recipe (and maybe rate it),
  and show the count on the list. Probably a new `Ratings` tab like the book club's `Reviews`:
  one row per person per recipe.
- **Favorites / want to try.** A personal list per person. It could live in the Sheet (so it follows
  you across devices) or in `localStorage` (simpler, but per device).
- **Print-friendly recipe page.** `@media print` styles: hide the header, notes form and buttons;
  keep the photo small; fit on one page where possible.

## Ideas

Unsorted, not agreed yet:

- **Bookmarklet import** for sites that block Google's servers (see decision 0002), if that turns
  out to be common.
- Photo thumbnails on the recipe list.
- Delete a recipe from the site. For now, delete the row in the Sheet.
- Show who last edited a recipe and when.
- Keep the screen awake while a recipe is open (Screen Wake Lock API), for cooking.
- Tap to check off ingredients and steps while cooking.
- Scale servings (needs ingredient quantities parsed out of the text; see decision 0004).
- Upload your own photos. They'd need storage, e.g. Google Drive through Apps Script.
- Side-by-side ingredients and steps on big screens.

## Possible backend upgrades

Google Sheets + Apps Script (decision 0001) is fine for now. These are the options worth a look if
it stops being fine, e.g. if requests (about 1–2 s each) feel too slow, or managing the Sheet gets
awkward. Noted 2026-12-15; check current pricing and limits before switching.

- **Cloudflare Workers + D1 (SQLite): the most likely next step.** A Worker is a small JS file
  much like `Code.gs`: the password check (as a Worker secret) and the recipe-import fetch move
  over almost unchanged. Deploys are one `npx wrangler deploy`, responses take tens of milliseconds,
  and the free tier doesn't sleep. If the Worker keeps the same JSON requests and responses,
  `app.js` only needs a new URL. The work is in swapping Sheet reads and writes for SQL and moving
  the data over (Sheet → CSV → D1). **Cost:** no spreadsheet to edit or back up by hand; fixes go
  through Cloudflare's dashboard or SQL, and adding columns means a schema migration.
- **Supabase (hosted Postgres).** The site could talk to the database directly, using one shared
  "family" login with row-level security, so there's almost no backend code, and its table editor
  feels spreadsheet-like. **Catches:** free projects pause after about a week without use (a recipe
  site could easily go quiet that long), and recipe import would still need a separate Edge
  Function, because browsers can't fetch other sites.

Not worth it here: Firebase (server functions, needed for import, require the pay-as-you-go plan),
Airtable (its API key can't be in the browser, so it still needs something like a Worker in front),
and anything self-hosted (a server to run and update).

## Done

- **2026-12-18:** the header (and the test banner) stays at the top of the window while scrolling. "Add a recipe" moved from the header to the recipe list, so on phones the header is one row (your name and Sign out beside the title).
- **2026-12-18:** on wide windows, line notes alternate between the left and right margins (decision 0008).
- **2026-12-18:** redrawing a recipe keeps its photo, and photo links that fail to load stay hidden, so the page doesn't jump when you pick whose note shows.
- **2026-12-18:** line notes always show, like ink in the margin: one note per line, with the other writers listed in pencil after the signature ("also Alex, Sam"); tap a name to see theirs. No count, dropdown or buttons. Tap a line to write, change or erase your note (decision 0007).
- **2026-12-16:** line notes are handwritten in the margin (Caveat, pen ink), with a "Notes from" picker when several people wrote on a line (decision 0006).
- **2026-12-15:** `npm run deploy:test` / `deploy:prod` deploy `Code.gs` with clasp instead of pasting it into the editor.
- **2026-12-15:** notes on single ingredients and steps, shown like document comments (decision 0005). The bottom section is now "Comments".
- **2026-12-12:** while data loads, the header robot switches to `chef-bot-thinking.svg`: whisk hand on hip, other hand on chin, and a spinning loading wheel on his display.
- **2026-12-11:** red site title; hand-drawn chef robot logo (`chef-bot.svg`), also used as the browser tab icon. Hovering the title swaps in `chef-bot-happy.svg` (waving, heart eyes).
- **2026-12-09: first version.** Shared-password sign-in, recipe list with search and categories,
  recipe pages, add and edit recipes, import from a link, notes (add, edit, and delete your own).
