# Skeleton

A skeleton holds the shape of content while it loads, so the page does not jump when it arrives.

`<span class="ce-skeleton" aria-hidden="true">` sized inline to match the real content (a row title, a chip, a line of text); the container carries `aria-busy="true"`. Use it for loads over 300ms; for actions, use the button's busy state (`aria-busy="true"` with a Spinner, see Spinner). The pulse stops under reduced motion.

**Shapes:** `ce-skeleton--line` (a line of text), `ce-skeleton--title` (a heading) and `ce-skeleton--row` (a row the height of a prominent control). `ce-loading-screen` with a `ce-loading-screen__body` holds skeleton lines in the middle of the page while the app starts.

Tokens: `surface-muted`, `radius-sm`.
