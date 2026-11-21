# Skeleton

A skeleton holds the shape of content while it loads, so the page does not jump when it arrives.

`<span class="ce-skeleton" aria-hidden="true">` sized inline to match the real content (a row title, a chip, a line of text); the container carries `aria-busy="true"`. Use it for loads over 300ms; for actions, disable the button and keep its label. The pulse stops under reduced motion.

Tokens: `surface-muted`, `radius-sm`.
