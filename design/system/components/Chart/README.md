# Chart

Charts show how much, over time or side by side. In `@ce/ui/views`; the UI gallery shows each one live, and the styles are in `packages/ui/src/styles/views.css`.

**Pick the form first**

- `ColumnChart`: counts over time, one axis, series stacked from the baseline. Two counts of different sizes are two charts, never two axes.
- `BarList`: things compared on one scale, such as the steps of a funnel. Each bar has its name before it and its value after it.
- `ShareBar`: a whole shared out among states, with a `ChartSwatch` and a name for each part beside it.
- One number is not a chart: write it large.

**Rules**

- Measures use `viz-strong`, `viz-medium` and `viz-muted`. States use `viz-positive`, `viz-waiting`, `viz-caution` and `viz-critical`, and only for states. Parts that touch never share a colour.
- Colour is never the only sign: every series and part is named in ink. A name, a value and a label are never written in a chart colour.
- Marks are thin, with 2px between them and a rounded end; gridlines are `line`.
- A column names its values when pointed at. A screen reader gets the same numbers as a table.
- Opens never appear.

**Tokens:** `viz-*`, `line`, `control-border`, `ink`, `ink-secondary`, `surface-muted`, `ui-small`, `ui-micro`.
