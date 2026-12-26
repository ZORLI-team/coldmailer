# DataTable

A data table lists items to compare across a few columns, such as mailboxes or domains, inside a bordered box that scrolls sideways on narrow screens.

**Parts**

- `ce-table-wrap` around `<table class="ce-table">`, with `<th scope="col">` headers.
- `ce-table__primary` and `ce-table__secondary` stack a name over its detail in one cell.
- `ce-meter` with `ce-meter__fill` (set its width) shows progress against a cap, always beside the numbers ("18 of 30").
- `ce-status-text--positive` and `ce-status-text--caution` colour a short status word in a cell; use a StatusChip in the last column instead when the row has one state.

**Rules**

- Use a table only when rows are compared across columns. Lists of conversations or prospects are list rows, not tables.
- Put the column people scan for first. Units go in the header ("Bounces, last 7 days").
- No zebra stripes; rows are split by `line`.

**Tokens:** `line`, `surface-panel`, `ink`, `ink-secondary`, `accent`, `positive`, `caution`, `radius-lg`.

**Large tables (version 3.1).** Lists people manage in bulk (Companies, Review, Mailboxes) add:

- `ce-table-toolbar` above the table: search, FilterPills and a column picker (Menu with checkboxes).
- Sortable headers: `<th aria-sort="ascending|descending|none"><button class="ce-sort">…</button></th>`, one sorted column at a time.
- Row selection: a first `ce-table__check` column with checkboxes; selected rows get `aria-selected="true"`.
- `ce-bulkbar` stands at the bottom of the list while rows are selected, so the rows do not move: the count, then actions as `ce-bulkbar__action`, destructive ones last.
- The next page comes as the reader scrolls to the end, with "Show more" below the last row.

In code these come from the dashboard's TanStack Table components, restyled with the tokens.
