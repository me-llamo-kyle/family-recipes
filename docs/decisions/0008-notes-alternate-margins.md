# 0008. Line notes alternate between the left and right margins

- **Status:** Accepted
- **Date:** 2026-12-18

## Context

0007 puts every line's note in the right margin on wide windows (1300px and up). When neighbouring
lines both have notes, the lower note gets pushed down to clear the one above, so it ends up beside
the wrong line. The left margin sat empty.

## Decision

- **Notes alternate sides by line position:** notes on the 1st, 3rd, 5th… ingredient or step go in
  the right margin; on the 2nd, 4th, 6th… in the left. Neighbouring lines always land on opposite
  sides.
- Left-margin notes sit past the bullets and step numbers and are right-aligned, so they hug the
  text the way right-margin notes do.
- The spot to write a note appears on the same side its note will go.
- Notes that are still too close in the same margin move down just enough to clear each other, as
  before, now counted per margin.
- Narrower windows and phones are unchanged: notes go under their lines.

## Alternatives considered

- **Alternate in page order among lines that have notes** (first note right, second left, and so on).
  This packs notes best, but adding or erasing a note flips every note below it to the other side,
  and starting to write on a line would rearrange the page while you write.

## Consequences

- Notes never change sides when someone writes or erases one.
- Notes on lines two apart (e.g. steps 1 and 3) share a margin, so a long note can still push
  the next one down.
- The left margin needs the same room as the right; at exactly 1300px both just fit.
