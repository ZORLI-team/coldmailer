# Spinner

A spinner says that an action someone just started is still running: saving a form, sending a reply, checking a domain. It answers the action, so it appears only after a press and goes away when the result arrives.

`<span class="ce-spinner" aria-hidden="true">`, 16px, in the colour of the text around it. It stops turning under reduced motion and stays as a still arc.

**Rules**

- Use it inside a busy button: `<button class="ce-btn" aria-busy="true" disabled>` with the spinner before the label. The label stays a verb, or says what is happening ("Checking…"); never a spinner alone.
- Content that is loading (a list, a page, a pane) uses Skeleton, shaped like what is coming, not a spinner.
- One spinner per action. Never a full-page spinner: while the app starts, `ce-loading-screen` shows skeleton lines.
- On its own (outside a button), give it a text alternative: `role="status"` with a visually hidden label.

**Tokens:** `focus-width`, and `currentColor` from the surrounding text.
