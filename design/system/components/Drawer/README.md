# Drawer

A drawer slides in from the right over the page: the company panel on small screens, quick edits, and the details of one row.

`<dialog class="ce-drawer">` (modal, with the `scrim` backdrop) holding `ce-drawer__head` (title and a Close button with `aria-label`), `ce-drawer__body` and an optional `ce-drawer__foot` with actions. Focus moves into it on open and back to the trigger on close; Escape closes it. Full width below 480px.

Tokens: `surface-panel`, `line`, `shadow-dialog`, `scrim`, `z-dialog`, `duration-slow`.
