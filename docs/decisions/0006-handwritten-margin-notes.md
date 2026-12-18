# 0006. Line notes look handwritten in the margin

- **Status:** Accepted. Replaces the "How it looks" part of 0005; how notes attach to lines is unchanged.
  Changed by [0007](0007-one-note-per-line-always-showing.md): notes now always show, one per line, without the
  count, dropdown or buttons; other writers are listed after the signature instead. The handwriting here still applies.
- **Date:** 2026-12-16

## Context

0005 showed line notes like comments in Google Docs: a yellow highlight, a speech-bubble count,
and a card listing every note. That works, but it doesn't feel like a family cookbook. The goal is
for notes to look like someone scribbled in the margin of a well-used book. A line with several
people's notes also turned into a long stack of cards.

## Decision

- **Handwriting:** line notes use [Caveat](https://fonts.google.com/specimen/Caveat), a casual
  handwriting font from Google Fonts (loaded in the same request as Source Serif, see 0003), in a
  blue-black pen ink (`--ink-pen`). Each note is signed "— Mom, Dec 4" and tilted slightly, with
  alternating angles, as if written in a hurry. There are no boxes, just ink.
- **Marking lines:** a line with notes gets a wavy pen underline instead of a highlight, plus its
  note count circled by hand (a slightly lopsided, tilted circle). The open line also gets the
  pale highlight, so it's clear which line the margin note belongs to.
- **One writer at a time:** when several people wrote on a line, a handwritten "Notes from
  [Mom ▾]" dropdown picks whose notes show. It starts on whoever wrote last, and switches to you
  after you add a note. All of one person's notes on that line show together. With only one
  writer, there's no dropdown; the signature says who wrote it.
- **Writing a note** happens in the same handwriting, on a dashed line rather than in a box.
- **Placement is unchanged from 0005:** in the right margin on wide windows, under the line on
  narrower ones and phones, with a faint pen stroke down the left joining it to the line.
- Controls (Add note, Edit, Delete, the × close) stay in the printed font or plain symbols, so
  they read as buttons, not handwriting. Comments at the bottom also stay in the printed font: they
  aren't margin notes.

## Alternatives considered

- **Show every note at once, handwritten.** Most book-like, but a line with three or four writers
  becomes a wall of scribbles, and in the margin it would run into the next lines' notes.
- **Tabs or chips with each writer's name.** Nice with two or three people, but they wrap badly in
  the narrow margin. A dropdown handles any number of people, and phones show their own picker.
- **A real handwriting font per person.** Charming, but it needs a font chosen per family member and
  more fonts to download, for little gain.

## Consequences

- One more web font to download (small, and cached after the first visit). If it fails to load,
  notes fall back to a system handwriting font, then to the default cursive font.
- Seeing everyone's notes on a busy line takes a few taps through the dropdown. The circled count
  shows how many there are.
- Caveat is less legible than the print font at small sizes, so notes are set larger (about 1.35×
  body text) and kept short in practice.
