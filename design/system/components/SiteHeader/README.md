# SiteHeader

The website's sticky header: wordmark, four destinations, sign in and the one primary action.

`<header class="ce-site-header">` holding `ce-site-header__inner`: the `ce-wordmark` ("Footnote" with `<sup>1</sup>`), `<nav class="ce-site-nav">`, then `ce-site-header__actions`. Below 768px the nav and the secondary action hide and `ce-site-menu-btn` appears. Place inside a `ce-site` root.

Tokens: `surface-page`, `line`, `accent`, `accent-ink`, `z-sticky`, `content-max`.
