# 0005. Notes on single ingredients and steps

- **Status:** Accepted. The look of line notes was changed by [0006](0006-handwritten-margin-notes.md).
- **Date:** 2026-12-15

## Context

Family members want to annotate a particular line ("Ours always takes 70 minutes" on the baking
step, "The blacker the better" on the bananas), the way you comment on a passage in a Google or
Word document. Notes on the whole recipe still matter too, so the existing "Notes" section at the
bottom is renamed "Comments".

Ingredients and steps are plain lines of text (0004), and anyone can edit a recipe. Lines get
added, removed, reordered and reworded, so a note can't simply point at "line 3".

## Decision

- **One table for both.** Line notes go in the existing `Notes` tab, with three new columns:
  `section` (`ingredients` or `steps`), `line_index` (its position, counting from 0, headings not
  counted) and `line_text` (the line as it read when the note was written). A comment is a note
  with a blank `section`. Old rows keep working: missing columns read as blank, so they're comments.
- **Notes follow their text.** When showing a recipe, each note goes on the line whose text
  matches its `line_text` (ignoring case and extra spaces). If several lines match, it goes on the
  one nearest its `line_index`. So reordering steps, or inserting a step above, doesn't move notes
  onto the wrong line.
- **If the line is gone or reworded, the note isn't lost.** It's listed under Comments, with a quote
  of the line it was on ("Note on a step that has since changed: “Bake 1 hour.”").
- **How it looks:** lines with notes get a soft yellow highlight and a speech-bubble marker with the
  count. Clicking a line (or its marker) opens its notes, oldest first, with a box to add one. On wide
  windows (1300px and up) the card sits in the right margin beside the line, like document comments.
  On narrower windows and phones there's no margin to use, so it opens directly under the line.
- **One line's notes open at a time.** Opening another line closes the first. This keeps cards
  from overlapping, however many notes a line has. Close with ×, Escape, or clicking the line again.
- Editing and deleting work like comments: only your own, matched by name (0001).

## Alternatives considered

- **Attach notes by position only.** Simple, but one inserted step shifts every note below it onto
  the wrong step, without anyone noticing.
- **Give every line a permanent ID.** Robust, but it needs hidden IDs in the ingredients and steps
  text or a row per line in the Sheet, which would undo the simple text format of 0004.
- **Show every line's notes in the margin at once,** like Google Docs. That needs layout code to stack
  cards without overlapping when neighbouring lines both have notes, and there's no margin on phones,
  where most cooking happens. Opening one at a time is simpler and works the same everywhere.
- **A separate `LineNotes` tab.** Cleaner on paper, but it duplicates the add, edit and delete code
  and means two places to look when fixing data by hand.

## Consequences

- Rewording a line, even fixing a typo, detaches its notes to Comments. They still show, with the old
  line quoted, so nothing is lost. If this becomes annoying, matching could be made fuzzier.
- If two lines have identical text, a note could switch to the other one when lines move. This is
  rare: it would need two identical lines and a reorder.
- The Notes tab gets three more columns. After updating `Code.gs`, run `setupSheets` once to add
  their headers. The code doesn't need the headers, but they make hand-editing the Sheet easier.
