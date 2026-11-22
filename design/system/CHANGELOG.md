# Changelog

The system follows semantic versioning. **Major:** a class, token or component is renamed or removed (the old name stays as an alias for one minor version first). **Minor:** something is added. **Patch:** a value is corrected without changing its meaning.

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
