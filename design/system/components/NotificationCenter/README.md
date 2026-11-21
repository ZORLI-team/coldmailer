# NotificationCenter

The notification center lists what happened while people were away, opened from the bell in the nav.

`ce-notifications` holds `ce-notifications__head` (title and Mark all read) and `<a class="ce-notification">` items that open the exact place to act. Unread items use `ce-notification--unread`. Each item: `ce-notification__title` (the news), `ce-notification__text` (one useful detail), `ce-notification__time`. Channels and defaults: the Notifications section of the brand book.

Tokens: `surface-panel`, `surface-sunken`, `surface-muted`, `line`, `accent`, `shadow-popover`.
