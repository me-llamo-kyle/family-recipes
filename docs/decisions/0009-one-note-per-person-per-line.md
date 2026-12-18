# 0009. One note per person per line

- **Status:** Accepted
- **Date:** 2026-12-18

## Context

Since 0007 the site shows each person's latest note on a line and, when you write on a line you've
written on before, changes your note there instead of adding another. But the Sheet could still
hold several notes from one person on one line: older notes from before 0007, and new ones if you
wrote on the same line from two devices, since each only knows what it loaded. Those extra notes
are invisible on the site and just clutter the Sheet.

## Decision

- **The backend keeps at most one note per person per line.** "Same line" means the same recipe,
  section and line text (ignoring case and extra spaces, the same matching the site uses to place
  notes, see 0005), and "same person" means the same name ignoring case, as everywhere else.
- **A second note replaces the first.** If `addNote` gets a line note from someone who already has one
  on that line, it rewrites their existing row (same `note_id`) with the new text, position and
  time, and returns it as usual. The site swaps it in place of the old one.
- **Rewriting a line note dates it now,** so the most recently written note is the one that shows
  first. Comments keep their original date when edited, so editing one doesn't reorder the list.
- **Existing extra notes are cleaned up once** by `removeOlderLineNotes`, run by hand from the
  Apps Script editor. It keeps each person's latest note per line and moves the older ones to a
  "Removed notes" tab rather than deleting them outright, logging what moved. Running it again
  does nothing.
- Comments (notes with no line) aren't affected: anyone can leave as many as they like.

## Alternatives considered

- **Refuse a second note** with an error. Simpler, but someone writing from a second device would
  lose what they typed for a reason they can't see.
- **A unique key in the Sheet.** Sheets has no such thing; the check has to be in `Code.gs`.
- **Delete older notes outright** in the cleanup. They're family notes; keeping a copy in a separate
  tab costs nothing, and the tab can be deleted once Kyle has looked it over.

## Consequences

- No new columns. After deploying, run `removeOlderLineNotes` once in each Apps Script project.
- `addNote` now reads the Notes tab before writing a line note. That's a few hundred rows at most,
  well within Apps Script limits.
- Two identical lines in one recipe count as the same line, so a person can only have one note
  across both. That needs two identical lines to come up at all.
- Notes added to the Sheet by hand can still break the rule; the site copes (it shows each person's
  latest), and running the cleanup again tidies them up.
