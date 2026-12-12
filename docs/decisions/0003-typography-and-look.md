# 0003. Typography and look

- **Status:** Accepted
- **Date:** 2026-12-09

## Context

Recipes are read on phones propped up in the kitchen, often by older relatives, so comfortable
reading matters more than anything else on the page. The look should be warm and simple: a
white or cream background and black text. (The book club's green-on-black terminal theme is fun,
but not for this.) We follow Matthew Butterick's
[Practical Typography](https://practicaltypography.com/).

## Decision

- **Font: [Source Serif 4](https://fonts.google.com/specimen/Source+Serif+4)** from Google Fonts,
  using the variable version with optical sizes, so headings and small text are each drawn at
  the right size. Butterick lists Source Serif among the few free fonts he calls "actually very
  good". It's warm, very readable on screens, and free to self-host or load from Google.
  - Fallbacks: Charter (Butterick's top free pick, built into Apple devices but not on Google
    Fonts), then Georgia.
- **Size:** 20px body text, 18px on narrow screens. Butterick recommends 15–25px for the web.
- **Line spacing:** 1.4, within his recommended 120–145%.
- **Line length:** a single column, at most 38rem wide, giving about 70–80 characters per line.
  He recommends 45–90 characters per line.
- **Colors:** cream paper (`#fbf8f1`), near-black ink (`#1c1a17`), and one muted terracotta accent
  (`#a8492a`) for link underlines, list markers and focus rings. Everything is in CSS variables at
  the top of `style.css`.
- **Emphasis is used sparingly:** bold for headings and names, italics for the recipe blurb, and
  small letterspaced capitals only for the category label.
- Form fields are at least 16px, so phones don't zoom in when someone taps them.
- Copy uses curly quotes and apostrophes (’ “ ”), not straight ones.

## Alternatives considered

- **Charter as the main font.** This is Butterick's favourite free font, but it isn't on Google
  Fonts, so it would have to be self-hosted. Source Serif is about as good and simpler to load.
- **Sans-serif (IBM Plex Sans, Source Sans).** Readable, but colder. A serif suits a recipe book.
- **A system font stack.** Zero loading, but it looks different on every device.

## Consequences

- The page depends on Google Fonts: a one-time font download per device, cached after that. If
  the fonts fail to load, the text falls back to Charter or Georgia and still looks fine.
- Long ingredient lists and steps scroll in one column on every screen size. Side-by-side layouts
  for big screens are a possible later improvement.
