# CommandPalette

The command palette finds anything and runs any action from the keyboard: open a company, jump to a thread, pause sending, switch workspace.

Opens with Ctrl K or Cmd K (and from the Search button) as a modal Dialog holding `ce-command`: `ce-command__input` (a combobox input), `ce-command__group` sections with `ce-command__heading`, and `ce-command__item` options (`aria-selected` on the active one) with a `ce-kbd` shortcut where one exists. Results show recent items first, then matches. In code: the dashboard's `cmdk` component, restyled.

Tokens: `surface-panel`, `line`, `shadow-dialog`, `accent-tint`, `accent-ink`, `ink-secondary`.
