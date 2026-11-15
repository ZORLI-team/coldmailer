# Notice

A notice is a short message inside a screen: the agent's read of a reply, or a problem the person needs to fix.

**Variants**

- `ce-notice ce-notice--agent`: what the agent concluded, with a spark icon in `accent`. Lead with the conclusion in bold, then the detail: "**Interested.** Asks whether it works with QuickBooks Online."
- `ce-notice ce-notice--caution`: something needs the person. Say what happened, what is paused and how to fix it, with the fixing action as a `ce-btn--caution` or a copyable record in `<code>`.
- `ce-notice`: a neutral fact, such as "Open and click tracking is off".

**Rules**

- One notice per pane at a time. Put it above the content it is about.
- Caution notices never blame the person and never say "error".
- Use `role="status"` for notices that appear after an action.

**Tokens:** `surface-muted`, `caution-tint`, `caution-line`, `caution`, `accent`, `ink`, `radius-md`.
