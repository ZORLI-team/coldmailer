# Field

A field pairs a visible label with an input, select or textarea, plus an optional hint or error.

**Markup:** `<label class="ce-field">Label<input class="ce-input"></label>`. Put hints in `ce-field__hint` and errors in `ce-field__error` under the control, and set `aria-invalid="true"` on the control when it has an error. Set `disabled` on a control that cannot be changed now, and say why beside it.

**Rules**

- Every control has a visible label. Placeholders show an example, never the label.
- Errors say what is wrong and how to fix it: "Port 25 is blocked. Use 465 or 587."
- Group related fields in a two-column grid on wide screens; it stacks on phones.
- Email bodies being edited use a textarea in the Letter family (see Letter), not `ce-textarea`.

**Tokens:** `control-border`, `surface-panel`, `ink`, `ink-tertiary`, `ink-secondary`, `caution`, `radius-md`, `control-md`, `focus`.
