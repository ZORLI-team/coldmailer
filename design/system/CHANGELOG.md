# Changelog

The system follows semantic versioning. **Major:** a class, token or component is renamed or removed (the old name stays as an alias for one minor version first). **Minor:** something is added. **Patch:** a value is corrected without changing its meaning.

## 4.4 (25 December 2026)

Fields and icons that say what they are (CR-227).

- Field: a disabled input, select or textarea is sunken with secondary ink. Selects and textareas show an error border too.
- FilterPill and SegmentedControl: a disabled one is faded.
- On a touch screen a field's text is 16px, so a phone does not zoom in when it is tapped.
- Icons: Tasks (`list-todo`), People (`users`) and Do not contact (`ban`), so no two sections share an icon.
- Drawer: when it closes, focus goes back to what opened it, as a Dialog's does.

## 4.3 (25 December 2026)

The right view for each kind of data, and a calmer layout (CR-205, CR-206).

- Chart: columns over time, bars to compare, and one bar shared out among states, each with its numbers in words.
- Board: work as cards in one column per state. Timeline: who gets what on which day, one row each.
- Tokens: `viz-positive`, `viz-waiting`, `viz-caution` and `viz-critical` for marks that show a state. `viz-medium` is a little lighter in the light theme, so it stands further from `viz-strong`.
- Field: `ce-field--inline` puts the label beside the control in a toolbar.
- DataTable: a stacked row on a phone is one short block, the first cell as its heading.

## 4.2 (18 December 2026)

Content loading that screen readers hear (CR-138).

- Loading (`ce-loading`): a status with `aria-busy="true"` and a visually hidden label, holding skeletons shaped like what is coming: one row, a list of three rows, or a page (a heading and three lines).

## 4.1 (17 December 2026)

Loading and busy states, so every screen shows them the same way (CR-136).

- Spinner (`ce-spinner`): a 16px arc in the text's colour that says an action someone started is still running. It stops turning under reduced motion.
- Button: a busy state, `aria-busy="true"` with a Spinner before the label, readable at 0.8 opacity with a progress cursor.
- Skeleton: shapes `ce-skeleton--line`, `ce-skeleton--title` and `ce-skeleton--row`, and `ce-loading-screen` for the app's start, which replace the app's own skeleton classes.

## 4.0 (30 November 2026)

Compact density (CR-135), so a working screen shows more before the fold, in the manner of Linear and Slack.

- Type: the interface scale is one step smaller. `ui-display` 22/28 (600), `ui-title` 18/24 (600), `ui-heading` 14/20 (600), `ui-label` 13/18 (500), `ui-body` 13/20, `ui-small` 12/16, `ui-micro` 11/14. Site, long-form, letter and email type are unchanged.
- Sizing: `control-sm` 28px (pills, small buttons, nav items), `control-md` 32px (buttons, inputs, selects, tabs), `control-lg` 36px (a prominent button). `control-lg` no longer means the touch target: that is the new `target-touch` (44px), and `target-fine` (24px, WCAG 2.5.8) is the smallest target with a mouse. `@ce/ui` sets `--target` to one or the other by `(pointer: coarse)`, and on a touch screen every button, nav item, tab, switch and input is drawn at least 44px tall.
- `nav-width` 224px, `content-max` 1440px; `radius-sm` 4px, `radius-md` 6px, `radius-lg` 8px.
- Letter: `letter-body` 15/24 and `letter-quote` 14/22, so a prospect's message reads at the size of the interface around it.
- Components: every interface `font` in components.css now names a type token instead of a literal, so a later density change is a token change. Buttons, nav items, table cells, list rows, fields, notices and empty states use tighter padding; button and nav icons are 16px.

## 3.4 (22 November 2026)

- Breakpoints: `bp-app-tablet` (834px) and `bp-app-desktop` (1200px), the app shell's phone, tablet and desktop shapes from the approved redesign, so every width the app's CSS switches at is a token. Media queries cannot read custom properties, so app CSS writes the value (or just under it, `833.98px`); a check in `packages/config` fails on any other width and on raw px font sizes or line heights in app CSS.

## 3.3 (22 November 2026)

- DataTable on a phone (768px and under): each row shows as label and value pairs, the labels taken from the column headers, so no column is cut off at the right edge. `stack={false}` on `Table` keeps the columns and scrolls sideways.

## 3.2 (22 November 2026)

- Sizing: `border-width` (1px, every border and rule), `focus-width` (2px, the focus outline and its offset), `underline-offset` (2px), `card-min` (220px, the narrowest card in a grid), `pane-min` (320px, the narrowest side column) and `main-min` (480px, the narrowest main column beside it), so app CSS stops repeating these as literals.
- Type: each type style is also a `--type-<name>` custom property holding its `font` value (`font: var(--type-ui-label)`), for CSS that cannot take the class.
- Wordmark: the name and the mark now come from the product's brand config (`packages/brand`), so a self-hosted, rebranded instance draws its own name in the same style.

## 3.1.2 (17 November 2026)

- `z-popover` raised from `40` to `55`, between `z-dialog` (50) and `z-toast` (60). At 40, a menu, select, popover, combobox or tooltip opened from inside a Dialog or Drawer drew under the scrim and could not be used. The stacking order is now sticky, dialog, popover, toast; the token keeps its name and meaning.

## 3.1.1 (15 November 2026)

- `control-border` (light) darkened from `#8a94a3` to `#828c9a`, so control edges meet 3:1 on every surface (page, panel, sunken, muted), not only on `surface-panel`. Dark is unchanged.

## 3.1 (15 November 2026)

- Brand assets: outlined wordmark (light and dark) and app icon in the Logos group.
- Icons: Lucide 1.64.0 as the only icon set, 38 meanings mapped on the Icons page.
- Code layer: shadcn/ui and Tailwind v4 mapping (`assets/Code/shadcn-theme.css`).
- CommandPalette, Drawer, Combobox (single and multiple), FileDrop, ErrorPage; DataTable toolbar, sorting, selection and bulk actions; `ce-kbd`.

## 3.0 (15 November 2026)

- Email: `Email` type group and `--font-email` stack; EmailTemplate with the system-email rules.
- Notifications: NotificationCenter, Banner, and the channel matrix in the brand book.
- SEO and social: SocialCard (1200 by 630), title, description, icon and structured-data rules.
- Long-form: `Long-form` type group and Prose for docs, blog, changelog and legal pages.
- Tooltip, Pagination and Skeleton.
- Quality and governance: testing matrix, versioning and contribution rules (this file).
- Breaking: `tokens.json` version 3; no names removed.

## 2.1 (15 November 2026)

- AI interaction patterns; SegmentedControl, ActivityLog, WhyDisclosure; verified-quote check and footnote highlighting on Evidence.

## 2.0 (14 November 2026)

- Self-hosted fonts; Website and Code type; chart colours, motion, z-index and breakpoint tokens; 14 components for the app and website; brand guidelines for Footnote.

## 1.0 (4 November 2026)

- Light and dark colour themes, Interface and Letter type, spacing, radius, sizing; nine components.
