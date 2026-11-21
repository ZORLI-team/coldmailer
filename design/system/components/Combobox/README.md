# Combobox

A combobox picks one or several values from a long list by typing: a persona, a mailbox pool, a country, the owner of a company.

`ce-combobox` (a label) holding `ce-combobox__control` (chosen values as `ce-tag` with a remove button, then an `<input role="combobox">`) and a `ce-combobox__list` of `ce-combobox__option` items (`role="option"`, `aria-selected`). Show `ce-combobox__empty` when nothing matches, with a way to create the value if that is allowed. Under ten choices, use a select or radios instead. In code: the dashboard's Popover with `cmdk`.

Tokens: `control-border`, `surface-panel`, `surface-muted`, `shadow-popover`, `accent-tint`, `focus`.
