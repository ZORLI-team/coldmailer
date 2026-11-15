# Dialog

A dialog asks for one decision that cannot be undone, such as removing a mailbox. Anything undoable uses a Toast with Undo instead.

Use the native `<dialog class="ce-dialog">` with `showModal()`, a `ce-dialog__title`, a `ce-dialog__text` that says exactly what happens, and `ce-dialog__actions`: the safe action first, the committing action named with its verb.

Tokens: `surface-panel`, `shadow-dialog`, `scrim`, `line`, `radius-lg`, `z-dialog`.
