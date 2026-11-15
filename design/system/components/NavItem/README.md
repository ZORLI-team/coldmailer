# NavItem

A nav item is one destination in the left navigation, with an 18px icon, a label and an optional count.

**Markup:** `<a class="ce-nav-item" href="…">` holding an icon, `<span class="ce-nav-item__label">` and `<span class="ce-nav-item__count">`. Mark the current page with `aria-current="page"`; it fills with `accent-tint`. Wrap items in `<nav aria-label="Main"><div class="ce-nav">…</div></nav>`.

**Rules**

- Order: Inbox, Review, Companies, Campaigns, Personas, Mailboxes, Results.
- Counts show work waiting (6 replies to answer, 18 prospects to review), not totals.
- Account, members and billing are not nav items: they open the BuildBase settings dialog from the bottom of the nav.

**Tokens:** `accent-tint`, `accent-ink`, `ink`, `ink-secondary`, `surface-muted`, `radius-md`, `control-lg`, `focus`.
