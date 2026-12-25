# Cold Email System

The design system for **Zorli** (decision D-014), an open-source, AI-native cold email product: it researches prospects, writes outreach where every claim cites a quote, sends from the user's own mailboxes and drafts every reply for approval. One system serves the app and the website. It is a calm, bordered workspace in one postal blue; anything a prospect reads is set like a letter, and every AI claim carries a footnote to a highlighted source.

## Principles

1. **Every claim has a footnote.** Claims about a prospect carry a superscript number (`ce-ref`) that points to a highlighted quote (`ce-evidence`). This is the product's promise, the brand's superscript 1 and the website's hero.
2. **The prospect's words look like a letter.** Email bodies, drafts and replies use Newsreader (`letter-body`). Interface and marketing text never does.
3. **The marker is for evidence only.** `marker` yellow appears only behind text quoted from a saved source. Never for emphasis, warnings or decoration.
4. **One accent, spent on action.** `accent` marks the one primary action in view, links, the active filter and focus. Two filled blue buttons in one view is one too many.
5. **Borders, not shadows.** Panes sit side by side, split by `line`. Shadows are only for things that float: menus, dialogs, toasts.
6. **States speak in words.** Every status shows its word; colour only sorts.
7. **Motion answers an action.** Opening, confirming, undoing. The website gets one orchestrated moment (the hero letter's footnotes linking up); nothing else animates on its own.

## Brand

- **Wordmark:** "Zorli" in Hanken Grotesk 700, letter-spacing -0.02em, with a superscript "1" in `accent` (`ce-wordmark`). On `inverse` grounds the word takes `on-inverse` and the numeral keeps `accent`'s dark-theme value.
- **Logo files** live in the Logos asset group: the wordmark for light grounds, the wordmark for dark grounds, and the app icon (Z with a superscript 1 on `inverse`), all outlined so they render without the font. Rules and clear space: the Logos group README.
- **Imagery:** the product itself (letters, evidence, inbox rows) drawn in the system's components. No stock photos, 3D shapes, gradient washes, people illustrations or invented customer logos.
- **Placeholders:** facts we do not have yet are bracketed, for example [YOUR PRICE] or [GitHub stars]. Never invent numbers, quotes or customers.

## Voice and content

- Sentence case everywhere. No all-caps labels, no tracked eyebrows above headings, no arrows or emoji in buttons, no exclamation marks.
- A button says what happens ("Approve and enrol", "Send reply", "Deploy to Cloudflare"); the result uses the same verb ("Enrolled", "Sent").
- Problems say what happened, what is paused and how to fix it.
- Name things as users see them: mailboxes, campaigns, replies, the do-not-contact list; never webhooks, Workflows or adapters.
- Website copy describes, it doesn't hype: say what the product does and what it refuses to do ("Nothing leaves without you", "Tracking is off until you turn it on").

| Instead of | Write |
| --- | --- |
| AI-powered outreach at scale | Cold email that cites its sources |
| Supercharge your pipeline | Replies, sorted and drafted for you to approve |
| Oops, something went wrong | alex@trybrightside.co was signed out after a password change. Its sends are paused; nothing was lost. |

## Colour

| Role | Tokens | Use |
| --- | --- | --- |
| Surfaces | `surface-page`, `surface-panel`, `surface-sunken`, `surface-muted` | Page and website ground; working panels and white bands; side panels; quiet fills |
| Lines | `line`, `control-border` | Dividers (decorative); control edges (3:1) |
| Text | `ink`, `ink-secondary`, `ink-tertiary` | Primary; supporting; least important |
| Action | `accent`, `accent-hover`, `on-accent`, `accent-tint`, `accent-ink` | Primary actions and links; selected rows, AI slots, the featured pricing column |
| Evidence | `marker` | Behind quoted source text only |
| Status | `positive`, `waiting`, `caution`, `critical`, each with `-tint` | Good; later; needs you; stopped |
| Solid | `inverse`, `on-inverse` | Workspace initial, evidence numbers, code blocks, toasts, the website's dark band |
| Charts | `viz-strong`, `viz-medium`, `viz-muted` | Positive replies, all replies, sent: differing in lightness as well as hue |
| Chart states | `viz-positive`, `viz-waiting`, `viz-caution`, `viz-critical` | Shares and bars of states only, never a further series; the text beside them stays in ink |
| Overlay | `scrim` | Behind dialogs |

Both themes keep every text pair at 4.5:1 and every control edge and chart mark at 3:1.

## Type

Two families, self-hosted in `fonts/` (SIL Open Font License, files in `assets/Licences/`): **Hanken Grotesk** (`--font-sans`, variable 100 to 900) for interface and website, **Newsreader** (`--font-letter`, variable weight 200 to 800, optical size 6 to 72) for letters and evidence. Code uses the platform's monospace stack (`--font-code`) and only for commands and code.

| Group | Styles | Use |
| --- | --- | --- |
| Website | `site-display` 64/68, `site-heading` 40/46, `site-lead` 20/31, `site-body` 17/27 | Marketing pages; display and heading step down below 768px |
| Interface | `ui-display` 22/28 to `ui-micro` 11/14 | The app |
| Letter | `letter-body` 15/24, `letter-quote` 14/22 | Emails and evidence |
| Code | `code-block` 14/22 | Commands |

Headlines never colour, italicise or bold a single word. Running text stays within `measure` (62ch).

## Layout

- **App:** left nav (`nav-width`) on `surface-page`; working panes on `surface-panel`; list, then detail, then context panes as flex children that wrap. Below `bp-desktop` the context pane becomes a drawer; below `bp-tablet` panes stack.
- **Website:** one column up to `content-max` (1200px), left-aligned text, sections padded `space-24` (`space-16` on phones), alternating `surface-page` and `surface-panel` bands with one `inverse` band for open source. No grids of identical cards: use lists, tables, steps and real product fragments.
- **Spacing:** 4px base, from `space-1` to `space-24`.
- **Lists, not cards.** Repeated items are rows split by `line`. The one exception is a Board, where the column is what a person reads.
- **What stays in view.** A page's title and actions, its tabs and a table's headings stay while the rest scrolls. A list or pane that fills the window scrolls on its own.

## Motion

`duration-fast` for hover and toggles, `duration-base` for menus, tabs and toasts, `duration-slow` for dialogs and the hero's single reveal, with `ease-standard` entering and `ease-exit` leaving. Respect reduced motion. No scroll-triggered fades on every section, no hover lifts on cards.

## Data visualisation

Bars and lines use `viz-strong`, `viz-medium` and `viz-muted`; shares of states use the chart state colours; gridlines `line`; labels `ink-secondary` at `ui-small`. Label series directly rather than with a colour-only legend. Opens never appear in results charts.

## AI interaction patterns

The product's AI acts on people's behalf, so these patterns are mandatory wherever it does.

- **Citations that hold up.** Every claim about a prospect carries a `ce-ref` to an Evidence item, and an Evidence item shows `ce-evidence__check` ("Quote matches the saved page") once the code check passes. A citation that fails the check is never shown; an invalid citation costs more trust than none.
- **Approval is the primary action.** Approve, Send and Undo are designed with the care of a main call to action: `ce-btn--primary` for the approval, a Toast with Undo right after.
- **Autonomy is a visible setting.** Three levels in a SegmentedControl: Draft only, Ask first (the default), Autopilot for chosen reply types. Never hidden in an advanced menu.
- **Show what the agent did.** An ActivityLog lists each agent action in plain words with its time and, where possible, Undo.
- **One-click stop.** "Pause all sending" is always reachable from the nav as a `ce-btn--caution`; pausing never loses anyone's place.
- **Explain on demand.** A WhyDisclosure under any agent conclusion (a reply label, a fit score, a skipped company) quotes the words it relied on.
- **Low confidence asks.** Below the confidence threshold the agent says so ("Needs a look") instead of guessing.

## Iconography

The icon set is **Lucide 1.64.0** (ISC licence, `assets/Licences/LICENSE-Lucide.txt`): 16px in buttons and navigation (18px elsewhere), stroke width 1.75, round caps and joins, `currentColor`, placed before their label with `space-2`. Each meaning has exactly one icon, listed on the Icons page; add a meaning there before using a new icon. In React use `lucide-react`; elsewhere inline the SVG with class `ce-icon`. Icon-only buttons need `aria-label`. No emoji, no second icon set, no filled illustration icons.

## Accessibility

Targets at least `target-fine` (24px) with a mouse and `target-touch` (44px) on a touch screen, where controls are also drawn that tall (4.0, CR-135); a 2px `focus` ring with 2px offset on every interactive element; text 4.5:1 and controls 3:1 in both themes; real `button`, `a`, `input`, `label`, `details` and `dialog` elements; selection through `aria-current`, `aria-selected`, `aria-pressed` and `aria-checked`, which the components style.

## Email (system and notification emails)

System emails (invites, approvals waiting, interested replies, mailbox problems, weekly results) are sent through BuildBase and follow these rules. Prospect-facing cold email is plain text written by people and the agent, and never uses these templates.

- **Build:** 600px single column, table-based layout, all styles inline, light theme only, with colours chosen so dark-mode clients that invert them stay readable (no pure white text on light fills, no images carrying text). Hex values come from the light theme: `ink` #18212b, `ink-secondary` #4a5563, `surface-page` #f3f5f8, `surface-panel` #ffffff, `line` #dce1e7, `accent` #2350c8, `marker` #fce68a.
- **Type:** `email-heading`, `email-body`, `email-small` on `--font-email` (Hanken Grotesk where the client loads it, the system stack otherwise).
- **Anatomy:** wordmark, one heading that states the news, one or two short paragraphs, quoted prospect words in the Letter family where relevant, one primary button (a bulletproof table button, 44px tall), a plain link fallback, then the footer: why they got it, a link to notification preferences, the workspace name and the postal address.
- **Every email has a plain-text version** with the same words and the link written out.
- **Subject lines** say the news: "Priya Raman is interested", "3 drafts are waiting for your approval", "alex@trybrightside.co needs reconnecting". No emoji, no "Action required!".
- **Preheader** text repeats the most useful detail, never "View in browser".

## Notifications

One event reaches people on the channels its urgency deserves. Members change their channels in BuildBase's notification preferences; these are the defaults.

| Event | In-app | Push | Email | Slack |
| --- | --- | --- | --- | --- |
| Interested reply or meeting request | Yes | Yes | Yes | Yes, if connected |
| Drafts waiting for approval | Yes | After 1 hour | Reminder after 4 working hours | No |
| Mailbox signed out or paused | Yes, plus a Banner | Yes | Yes | Yes, if connected |
| Research run finished | Yes | No | No | No |
| Credits running low | Yes, plus a Banner | No | Yes, to admins | No |
| Dead letters or system alerts | Yes, to admins | Yes, to admins | Yes, to admins | Yes, if connected |
| Weekly results | No | No | Yes | No |

- **In-app:** the NotificationCenter, opened from the bell in the nav, newest first, unread first time only.
- **Banner** for states that affect the whole screen (sending paused, credits low, setup incomplete); Notice for one panel; Toast for the result of an action.
- **Copy:** title states the news, text gives the one detail that helps decide what to do, the action opens the exact place to act. Push titles stay under 45 characters.

## SEO and social

- **Titles:** "<Page name> | Zorli", 60 characters at most; the home page is "Zorli: cold email that cites its sources".
- **Descriptions:** 140 to 160 characters, the page's promise in plain words.
- **One `h1` per page,** headings in order, descriptive link text, `alt` on every meaningful image.
- **Social image:** a SocialCard (1200 by 630) per page, generated at build time from the page title; `og:` and `twitter:card` = `summary_large_image`.
- **Icons:** `favicon.svg` (the F with superscript 1 on `inverse`), a 32px PNG, a 180px Apple touch icon, a 512px maskable icon, `theme-color` from `surface-page`.
- **Structured data (JSON-LD):** `Organization` and `SoftwareApplication` (with `offers` once prices exist) on the home page, `FAQPage` where an FAQ appears, `BreadcrumbList` on docs pages.
- **Crawling:** canonical URLs, `sitemap.xml`, `robots.txt` (the app and API hosts are `noindex`), and `llms.txt` summarising the product and linking the docs for AI agents.
- **Speed:** Core Web Vitals in the good range: Largest Contentful Paint within 2.5 seconds, Interaction to Next Paint within 200 milliseconds, Cumulative Layout Shift under 0.1. Fonts are preloaded and use `font-display: swap`.

## Long-form

Docs, blog posts, the changelog and legal pages use Prose (`ce-prose`) and the `Long-form` type group: headings `prose-h1` to `prose-h3`, body `prose-body` within `measure`, real lists, tables and code blocks. Footnotes in long-form use `ce-ref` and an Evidence-style list at the end. Legal pages show their effective date under the title.

## Quality and testing

Every component and screen is checked against this matrix before it ships:

- **States:** default, hover, focus-visible, active, selected, disabled, loading (Skeleton), busy (a button with a Spinner), empty (EmptyState), error, and very long content.
- **Themes and widths:** light and dark; 375px, 768px, 1280px and 1440px.
- **Accessibility:** no automated accessibility violations (axe); keyboard-only walkthrough; every text pair 4.5:1 and every control edge, focus ring and chart mark 3:1 in both themes.
- **Visual regression:** a screenshot per state, theme and width, compared on every change to `packages/ui`.
- **Content:** sentence case, no placeholder left unbracketed, no invented numbers.

## Governance

- Versions follow the changelog section (CHANGELOG.md): major for renames and removals (with a one-minor alias), minor for additions, patch for corrections.
- A new component needs: a real use in a screen, a README (summary, markup, rules, tokens), a preview of its states, and a pass of the quality matrix.
- New colours or sizes go into `tokens.json` first; components never hard-code values.
- The product's `packages/ui` is generated from this system's `tokens.json` and `components/bundle.css`; BuildBase's pre-built screens are themed from the same tokens using the SDK's theming options.

## Code layer

The product's React components are built on shadcn/ui (Radix primitives, Tailwind CSS v4), taken from BuildBase's admin-dashboard example, and restyled with this system's tokens. `assets/Code/shadcn-theme.css` maps every shadcn colour, radius and font variable onto the tokens through Tailwind's `@theme inline`, so `bg-primary` is `accent`, `border-input` is `control-border` and `ring-ring` is `focus`. Note one trap: shadcn's own `accent` means a hover fill and maps to `surface-muted`, never to the brand blue.

- Generic controls (Button, Field, Switch, Tabs, Menu, Dialog, Drawer, Combobox, Tooltip, Toast, DataTable, CommandPalette) use the shadcn component restyled by the mapping, and must look like this system's preview.
- Product components (Letter, Evidence, AnnotatedLetter, StatusChip, ListRow, StepList, ActivityLog, WhyDisclosure, NotificationCenter, Banner) are this system's own, written with Tailwind classes or the `ce-` classes.
- Non-React surfaces (the website, docs, system emails, the design canvas) use `tokens.css` and `components/bundle.css` directly.
- Dark mode sets `data-theme="dark"` on `<html>`; shadcn's `.dark` palette is not used.

## Components

All components are CSS classes prefixed `ce-` in `components/bundle.css`, built on the tokens, each with a guide and a live preview.

- **Foundations:** Icons
- **Actions:** Button, FilterPill, Menu, CommandPalette
- **Forms:** Field, Switch (with checkbox and radio styles), SegmentedControl, Combobox, FileDrop
- **Status:** StatusChip, Notice, Toast, Banner, NotificationCenter, Skeleton, Spinner
- **Navigation:** NavItem, Tabs, SiteHeader, Pagination
- **Content:** Letter, Evidence, AnnotatedLetter, Avatar, StepList, EmptyState, ErrorPage, CodeBlock, ActivityLog, WhyDisclosure
- **Data:** DataTable (with toolbar, sorting, selection and bulk actions), ListRow, PricingTable, Chart, Board, Timeline
- **Email:** EmailTemplate
- **Overlays:** Dialog, Drawer, Tooltip, CommandPalette
- **Website and content:** SiteHeader, AnnotatedLetter, PricingTable, FAQ, CodeBlock, Prose, SocialCard, plus the section helpers `ce-site`, `ce-section`, `ce-section__inner`, `ce-section--panel`, `ce-section--inverse`

## Consuming this system

Namespace: `ColdEmail` (folder `coldemail` on a Design canvas). Load `tokens.css`, then `components/bundle.css`. On a Design canvas, link `ds/coldemail/tokens.css` and then `ds/coldemail/components/bundle.css` after the `support.js` line; fonts load from `ds/coldemail/fonts/` through `tokens.css`. In the product, `packages/ui` generates the same two files from this system's `tokens.json` and `components/bundle.css`.
