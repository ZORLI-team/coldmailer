# Button

A button runs one action and says what that action is: "Approve and enrol", "Send reply", "Reconnect".

**Variants**

- `ce-btn ce-btn--primary`: the single main action on a screen. One per screen.
- `ce-btn`: secondary actions next to it.
- `ce-btn ce-btn--quiet`: low-emphasis actions in dense places such as a thread header.
- `ce-btn ce-btn--add`: dashed, for adding an item to a list ("Add a step", "Add title").
- `ce-btn ce-btn--caution`: an action that fixes a problem, inside a caution notice ("Reconnect").
- Add `ce-btn--sm` inside dense rows; it drops to `control-sm` (32px), so leave space around it.

**Rules**

- Use `<button>` for actions and `<a class="ce-btn">` for navigation.
- Labels are verbs in sentence case. No arrows or emoji in labels.
- Icons are optional, 18px, before the label. An icon-only button needs `aria-label`.
- Disabled buttons keep their label and say why nearby ("Nothing sends until DMARC passes").
- While its action runs, a button is busy: `aria-busy="true"` and `disabled`, with a Spinner (`ce-spinner`) before the label in place of its icon. Only the button that was pressed turns busy; others nearby are just disabled.

**Tokens:** `accent`, `accent-hover`, `on-accent`, `control-border`, `surface-panel`, `surface-muted`, `radius-md`, `control-lg`, `focus`.
