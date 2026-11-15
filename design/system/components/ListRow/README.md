# ListRow

A list row is one item in a scrolling list (a conversation, a prospect, a company) with a title, meta, a supporting line and chips.

Use `<button class="ce-row">` (or `<a>` when it navigates) inside `ce-list`. Mark the open item with `aria-current="true"` and unread ones with `ce-row--unread`. Parts: `ce-row__main`, `ce-row__top`, `ce-row__title`, `ce-row__meta`, `ce-row__sub`, `ce-row__snippet`, `ce-row__chips`, `ce-row__score`.

Rules: one line per part, ellipsis on overflow; at most two chips; never a card grid instead of rows.

Tokens: `line`, `surface-panel`, `surface-muted`, `accent-tint`, `accent`, `ink-secondary`.
