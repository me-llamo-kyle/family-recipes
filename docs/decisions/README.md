# Decision records

Each file here records one significant decision about how the recipe book is built: what we
decided, why, and what it costs us. These are "Architecture Decision Records" (ADRs), using the
short format from [Michael Nygard](https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions).

They exist so that months from now, "why on earth is it built like this?" has an answer, including
the options that were considered and turned down.

## How to use them

- **One decision per file**, numbered in order: `0005-short-title.md`. Copy [`template.md`](template.md).
- **Write one when a choice is hard to reverse or worth explaining**: a new backend, a data format,
  a dependency, a change in who can do what. Small UI tweaks don't need one.
- **Proposed while in progress.** A new record starts as `Proposed`. Until the work is committed,
  revise it as the feature changes; there's no history worth keeping yet. Mark it `Accepted` in the
  commit that ships the work.
- **Don't rewrite history.** Once a record is `Accepted`, leave it be. If the decision changes, write a
  new record and mark the old one `Superseded by 00NN` (or changed by it). The old reasoning stays
  readable.
- **Ideas and plans** go in [`../ROADMAP.md`](../ROADMAP.md), not here. When an idea gets built and
  involved a real choice, that choice gets a record.

## Index

| #    | Decision | Status |
| ---- | -------- | ------ |
| [0001](0001-static-site-with-google-sheets-backend.md) | Static site on GitHub Pages with a Google Sheets backend | Accepted |
| [0002](0002-import-recipes-in-apps-script.md) | Import recipes from links in Apps Script, using schema.org data | Accepted |
| [0003](0003-typography-and-look.md) | Typography and look | Accepted |
| [0004](0004-recipe-text-format.md) | Store ingredients and steps as plain lines of text | Accepted |
| [0005](0005-notes-on-lines.md) | Notes on single ingredients and steps | Accepted (look changed by 0006) |
| [0006](0006-handwritten-margin-notes.md) | Line notes look handwritten in the margin | Accepted (changed by 0007) |
| [0007](0007-one-note-per-line-always-showing.md) | One note per line, always showing, like ink in the margin | Accepted (changed by 0008, 0009) |
| [0008](0008-notes-alternate-margins.md) | Line notes alternate between the left and right margins | Accepted |
| [0009](0009-one-note-per-person-per-line.md) | One note per person per line | Accepted |
