# 0007. One note per line, always showing, like ink in the margin

- **Status:** Accepted. Which margin notes go in was changed by [0008](0008-notes-alternate-margins.md).
  Older notes from one person on a line are no longer kept: see [0009](0009-one-note-per-person-per-line.md).
- **Date:** 2026-12-18

## Context

0006 made line notes handwritten, but they still behaved like a website's comment threads: you
clicked a line to open its notes, and got a close ×, a circled count, a "Notes from" dropdown,
an Add note button, and Edit and Delete links. The goal is for notes to look as close as possible
to a handwritten note in the margin of a book: there when you open the page, with as little as
possible that looks like a control. It should still be possible to read what each person wrote.

## Decision

- **Each line shows one note,** always, without clicking: the most recent one. On wide windows
  (1300px and up) it's in the right margin beside its line; on narrower windows and phones it's
  under the line. The line keeps its wavy pen underline.
- **Each person counts once.** Only a person's latest note on a line is shown or offered; their
  older notes there stay in the Sheet but don't show.
- **Co-signatures pick whose note shows.** A note is signed "— Mom, Dec 4", and anyone else who
  wrote on the line is listed after it in grey pencil: "also Alex, Sam" (most recent first). Tapping
  a name shows that person's note, and the names reshuffle. The choice lasts until you leave the
  recipe.
- **No other controls on the page.** The circled count, "+" marker, ×, dropdown and the Edit /
  Delete links are gone.
- **Tap a line to write on it.** The note's place turns into a spot to write in the same
  handwriting, already signed with your name. If you've written on the line before, you're changing
  your (latest) note there, even if someone else's is showing; otherwise you start one. After saving,
  yours is the note showing. Enter saves (Shift+Enter for a new line); Escape or tapping the line
  again cancels. Small, quiet Save, Cancel and (for your own note) Erase links in the print font show
  only while writing. Erase asks once before deleting.
- **Notes in the margin don't overlap.** When lines with notes are close together, a note moves down
  just enough to clear the one above (a few lines of JavaScript, rerun on resize and once the
  handwriting font has loaded).
- Keyboard users reach each line through a button that stays hidden until it has focus; the names
  are buttons too.
- How notes attach to lines (0005) and the handwriting itself (0006) are unchanged.

## Alternatives considered

- **Keep click-to-open, minus the controls.** Fewer pieces of UI, but notes you have to know to
  click for aren't really margin notes.
- **Show every note on the line.** 0005 and 0006 turned this down: busy lines turn into a wall of
  scribbles, and on wide windows they run into each other.
- **Other ways to pick whose note shows:**
  - A "whose copy?" picker for the whole page ("Notes in Mom’s hand"). A nice fit for a book, and
    it could still be added on top, but you can't mix people line by line.
  - Tapping the signature to cycle through people. Hard to discover, and slow with several writers.
  - A pen color per person, with colored ticks to tap. Charming, but it needs colors assigned to
    people, and gets muddy past five or six.
  - Overlapping paper slips. More scrapbook than margin, and bulky on phones.
  - Swiping between notes. Nothing on the page tells you it's there.
- **CSS floats for the margin** (as in Tufte CSS), which stack without overlapping and need no
  JavaScript. They need the note before the line's text in the page, which puts it above the line
  on phones and reads it before the line to screen readers.

## Consequences

- **A person's older notes on a line can't be seen on the site,** only in the Sheet. This is a
  trial; if it works, the plan is to store only one note per person per line (see the roadmap), which
  matches how writing already behaves (changing your note rather than adding another).
- Each busy line gets a short pencil line of names, and phones get longer recipe pages, since every
  line's note shows under it.
- Picking a name isn't remembered between visits; each visit starts with the most recent notes.
