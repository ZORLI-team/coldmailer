# FilterPill

A filter pill narrows a list to one view, such as Needs reply or Interested, and shows how many items it holds.

**Markup:** a row of `<button class="ce-pill" aria-pressed="false">` inside `ce-pill-row`. The active pill has `aria-pressed="true"` and turns `accent`.

**Rules**

- One pill is pressed at a time in a single-choice row.
- Put the count after the label: "Needs reply 6". Leave the count off when it is zero or unknown.
- Pills are 32px tall; keep at least 6px between them.

**Tokens:** `accent`, `on-accent`, `control-border`, `surface-panel`, `surface-muted`, `radius-pill`, `control-sm`, `focus`.
