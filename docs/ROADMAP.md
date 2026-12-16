# Roadmap

Ideas and plans. When something here gets built and involves a real choice, record the choice in
[`decisions/`](decisions/README.md) and move the item to "Done".

## Next up

Agreed ideas, not built yet:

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

## Done

- **2026-12-15:** notes on single ingredients and steps, shown like document comments (decision 0005). The bottom section is now "Comments".
- **2026-12-12:** while data loads, the header robot switches to `chef-bot-thinking.svg`: whisk hand on hip, other hand on chin, and a spinning loading wheel on his display.
- **2026-12-11:** red site title; hand-drawn chef robot logo (`chef-bot.svg`), also used as the browser tab icon. Hovering the title swaps in `chef-bot-happy.svg` (waving, heart eyes).
- **2026-12-09: first version.** Shared-password sign-in, recipe list with search and categories,
  recipe pages, add and edit recipes, import from a link, notes (add, edit, and delete your own).
