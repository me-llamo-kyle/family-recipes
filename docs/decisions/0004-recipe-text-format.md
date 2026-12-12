# 0004. Store ingredients and steps as plain lines of text

- **Status:** Accepted
- **Date:** 2026-12-09

## Context

Each recipe needs ingredient and step lists, sometimes split into sections ("For the sauce",
"For the topping"). The data lives in a Google Sheet (0001) that Kyle may edit by hand, and the
add/edit form has to be easy for non-technical family members.

## Decision

- `ingredients` and `steps` are each one Sheet cell holding **one item per line**.
- **A line ending in a colon starts a section** (`For the sauce:`). Imports turn schema.org
  `HowToSection` names into such lines.
- When shown, ingredient lines lose a leading `-`, `*` or `•`, and step lines lose a leading
  `1.`, `2)`, `Step 3:` and so on, because the page adds its own bullets and numbers. Step numbers
  continue across sections.
- No Markdown or other formatting in recipes or notes. Text is shown as typed, with line breaks kept.
- **Every value is written to the Sheet as plain text** (number format `@`). Otherwise Sheets
  treats values the way it treats typing: servings like `4/6` become dates, and an ingredient line
  like `- 2 eggs` or `=…` becomes a formula.

## Alternatives considered

- **One Sheet row per ingredient or step.** More "proper", but much harder to edit by hand and to
  write from the form.
- **JSON in the cell.** Precise, but unreadable and easy to break when editing the Sheet.
- **Markdown.** Flexible, but family members would have to learn its rules, and stray `*` or `#`
  characters from pasted recipes would render oddly.

## Consequences

- The form is just two big text boxes, and pasting from anywhere works.
- An ingredient that genuinely ends in a colon becomes a heading. This is rare, and the fix is to
  drop the colon.
- No structured quantities, so scaling servings would need a parser later (see ROADMAP).
