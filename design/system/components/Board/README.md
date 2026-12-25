# Board

A board shows work as cards in one column per state, read from left to right, so a person sees at once what needs them and what is under way. In `@ce/ui/views`; the UI gallery shows it live, and the styles are in `packages/ui/src/styles/views.css`.

**Parts**

- `Board` with a name, holding two to five `BoardColumn`s.
- `BoardColumn`: the state's name, a swatch in its colour and how many there are in all, also those not shown. `foot` leads to the rest.
- `BoardCard`: one link. Its title, why it stands here, its chips and a last line for its kind and time. `current` marks the open one.

**Rules**

- Use it where the state is what a person reads, and offer the list beside it: a list is better for many items of one state.
- Cards are dragged only where a person may move the work. Where agents or decisions move it, a card opens the item.
- Each column scrolls on its own under its name. On a phone the columns stand side by side and scroll sideways.
- An empty column says so in words.

**Tokens:** `surface-page`, `surface-panel`, `line`, `control-border`, `accent`, `accent-tint`, `radius-lg`, `radius-md`, `focus`.
