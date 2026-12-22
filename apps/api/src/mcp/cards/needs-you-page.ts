/**
 * The "What needs you" card (CR-159, the first card of CR-142): the page a
 * host that renders MCP Apps, such as Claude or ChatGPT, shows for the
 * `show_needs_you` tool. The page is the same for everyone and holds no
 * data; the host hands it the tool's answer. It loads nothing from outside
 * (CL-SEC-06), so it works under the protocol's strictest default policy.
 * BuildBase's agent stack drops a resource's `_meta`, so it could not ask
 * the host for more, nor for a border: the card draws none.
 *
 * Structure takes the host's colours and font when it gives them, else the
 * design system's (design/system/tokens.json, CR-120), light or dark.
 */
import { BRAND } from "@ce/brand";
import { colorValues, sizeValues, typeValues } from "@ce/ui/token-values";
import { NEEDS_YOU_SCRIPT } from "./needs-you-script.ts";

export const NEEDS_YOU_TOOL = "show_needs_you";
/**
 * Hosts cache a card by this address: raise the number whenever the page
 * changes in a way an answer already shown, or a cached page, cannot follow.
 */
export const NEEDS_YOU_URI = `ui://${BRAND.slug}/needs-you-v1.html`;
/** The media type of an MCP Apps page. */
export const CARD_MIME_TYPE = "text/html;profile=mcp-app";

/** The card's own words, handed to its script as data. */
export const NEEDS_YOU_TEXT = Object.freeze({
  tool: NEEDS_YOU_TOOL,
  heading: "What needs you",
  allClear: "Nothing needs you right now.",
  missing: "Could not check:",
  checked: "Checked at",
  refresh: "Refresh",
  openApp: `Open ${BRAND.name}`,
  failed: "This could not be read. Ask again in the chat.",
  cancelled: "This was stopped before it finished.",
  refreshFailed: "Could not refresh. Try again, or ask in the chat.",
  linkBlocked: "The link did not open. Copy it into your browser:",
});

type Color = keyof typeof colorValues.light;
const color = (name: Color) => `light-dark(${colorValues.light[name]},${colorValues.dark[name]})`;
const size = sizeValues;

const STYLE = `
:root{color-scheme:light dark;--ink:var(--color-text-primary,${color("ink")});--quiet:var(--color-text-secondary,${color("ink-secondary")});--line:var(--color-border-tertiary,${color("line")});--hover:var(--color-background-secondary,${color("surface-muted")});--accent:${color("accent")}}
*{box-sizing:border-box}
html,body{margin:0;background:transparent}
body{color:var(--ink);font:${typeValues["ui-body"]};font-family:var(--font-sans,system-ui,-apple-system,"Segoe UI",sans-serif);padding:var(--inset-top,0) var(--inset-right,0) var(--inset-bottom,0) var(--inset-left,0)}
main{padding:${size["space-3"]} ${size["space-4"]}}
h1{margin:0 0 ${size["space-2"]};font:${typeValues["ui-heading"]};font-family:inherit}
ul{margin:0;padding:0;list-style:none}
li{border-top:${size["border-width"]} solid var(--line)}
p{margin:${size["space-2"]} 0}
a{color:var(--accent)}
.row{display:flex;align-items:center;gap:${size["space-4"]};min-height:${size["target-touch"]};padding:${size["space-2"]} 0;color:inherit;text-decoration:none}
.words{flex:1;min-width:0;display:grid}
.title{font-weight:600}
.title,.detail,.note{overflow-wrap:anywhere}
.detail,.note{color:var(--quiet)}
.action{flex:none;color:var(--accent);font-weight:600}
a.row:hover{background:var(--hover)}
a.row:hover .action,a.app:hover{text-decoration:underline;text-underline-offset:${size["underline-offset"]}}
.foot{display:flex;flex-wrap:wrap;align-items:center;gap:0 ${size["space-4"]};border-top:${size["border-width"]} solid var(--line)}
.foot .detail{flex:1;white-space:nowrap}
.again,.app{display:inline-flex;align-items:center;min-height:${size["target-touch"]};padding:0;border:0;background:none;color:var(--accent);font:inherit;font-weight:600;text-decoration:none;cursor:pointer}
.again:hover{text-decoration:underline;text-underline-offset:${size["underline-offset"]}}
.again:disabled{color:var(--quiet);cursor:default}
a:focus-visible,button:focus-visible{outline:${size["focus-width"]} solid var(--accent);outline-offset:${size["focus-width"]};border-radius:${size["radius-sm"]}}
.wait{height:${size["target-touch"]};margin-top:${size["space-2"]};border-radius:${size["radius-md"]};background:var(--hover)}
`;

/** The whole page; it is fixed, and nothing of a workspace is in it. */
export function renderNeedsYouCard(): string {
  return [
    '<!doctype html><html lang="en"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="color-scheme" content="light dark">',
    `<title>${NEEDS_YOU_TEXT.heading}</title><style>${STYLE}</style></head>`,
    `<body><main id="card" aria-busy="true"><h1>${NEEDS_YOU_TEXT.heading}</h1>`,
    '<div class="wait"></div><div class="wait"></div></main>',
    `<script type="application/json" id="text">${JSON.stringify(NEEDS_YOU_TEXT).replaceAll("<", "\\u003c")}</script>`,
    `<script>${NEEDS_YOU_SCRIPT}</script></body></html>`,
  ].join("");
}
