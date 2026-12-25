# Timeline

A timeline shows who gets what on which day, one row each, as a Gantt chart. In `@ce/ui/views`; the UI gallery shows it live, and the styles are in `packages/ui/src/styles/views.css`.

**Parts**

- Days across the top, today named and tinted, weekends quieter.
- Groups of rows; a row has its name, what comes next, and its marks. A line runs from the first mark to the last, also past the days shown.
- Marks hold a number or one letter. `done` is full, `next` outlined, `later` dashed, `held` in the caution colour, so the state shows without colour.

**Rules**

- Show about two weeks, starting a little before today, with a way to earlier and later days.
- Put a legend of the marks above it, and say what a later time means when it can still move.
- It is a table: the days and the names stay in view while it scrolls, and each mark is said in words to a screen reader.
- On a phone use a list by day instead.

**Tokens:** `accent`, `accent-tint`, `accent-ink`, `on-accent`, `viz-strong`, `viz-medium`, `caution`, `caution-tint`, `surface-panel`, `surface-sunken`, `surface-muted`, `line`, `focus`.
