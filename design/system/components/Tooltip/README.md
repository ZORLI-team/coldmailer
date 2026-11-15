# Tooltip

A tooltip names an icon-only control or shows a truncated value in full. It never holds information people need to act.

`<span class="ce-tooltip" role="tooltip" id="…">` referenced by the trigger's `aria-describedby`; shown on hover and keyboard focus after 300ms, hidden on Escape. One line, under 60 characters. Icon-only buttons still carry `aria-label`.

Tokens: `inverse`, `on-inverse`, `shadow-popover`, `z-popover`.
