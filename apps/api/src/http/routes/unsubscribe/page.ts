/**
 * The unsubscribe pages `/u/{token}` answers: the confirm page (GET, which
 * never suppresses), the page after unsubscribing, and the page for a link
 * that does not work. Self-contained HTML with no script and no outside
 * request (CL-SEC-06): colours, type and spacing are the design system's
 * tokens, read from @ce/ui's generated values (design/system/tokens.json,
 * CR-120), light or dark from the reader's system setting. Nothing from the
 * request is written into the page.
 */

import { colorValues, sizeValues, typeValues } from "@ce/ui/token-values";

export type UnsubscribePage = "confirm" | "unsubscribed" | "invalid";

/** The hidden field the confirm button posts, so a confirmation is told from a one-click POST. */
export const CONFIRM_FIELD = "confirm";
export const CONFIRM_VALUE = "page";

/** Every response of `/u/{token}`: never cached, indexed, framed or sent on as a referrer. */
export const PAGE_HEADERS = Object.freeze({
  "Cache-Control": "no-store",
  "Content-Security-Policy":
    "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow",
});

/** The design tokens the page uses, light and dark, as CSS custom properties. */
const COLORS = [
  "surface-page",
  "surface-panel",
  "line",
  "ink",
  "ink-secondary",
  "accent",
  "accent-hover",
  "on-accent",
  "positive",
  "caution",
] as const;

function colorBlock(theme: keyof typeof colorValues): string {
  return COLORS.map((name) => `--${name}:${colorValues[theme][name]}`).join(";");
}

/**
 * The page loads no web font (it speaks for the sender, not the product), so
 * the type styles use the visitor's own system font on purpose; and, as the
 * design system asks, headings never take a colour: a bar above shows the
 * outcome (CR-123, UI-20).
 */
const SYSTEM_FONTS = 'system-ui,-apple-system,"Segoe UI",Roboto,sans-serif';

const STYLE = `
:root{color-scheme:light dark;--font-sans:${SYSTEM_FONTS};${colorBlock("light")}}
@media (prefers-color-scheme:dark){:root{${colorBlock("dark")}}}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;background:var(--surface-page);color:var(--ink);font:${typeValues["ui-body"]}}
main{max-width:${sizeValues["main-min"]};margin:0 auto;padding:${sizeValues["space-10"]} ${sizeValues["space-4"]}}
section{background:var(--surface-panel);border:${sizeValues["border-width"]} solid var(--line);border-radius:${sizeValues["radius-lg"]};padding:${sizeValues["space-8"]} ${sizeValues["space-7"]}}
h1{margin:0 0 ${sizeValues["space-3"]};font:${typeValues["ui-title"]}}
p{margin:0 0 ${sizeValues["space-4"]};color:var(--ink-secondary)}
p:last-child{margin-bottom:0}
h1.positive::before,h1.caution::before{content:"";display:block;width:${sizeValues["space-8"]};height:${sizeValues["space-1"]};margin-bottom:${sizeValues["space-3"]};border-radius:${sizeValues["radius-md"]}}
h1.positive::before{background:var(--positive)}
h1.caution::before{background:var(--caution)}
button{min-height:${sizeValues["control-lg"]};padding:0 ${sizeValues["space-4"]};border:0;border-radius:${sizeValues["radius-md"]};background:var(--accent);color:var(--on-accent);font:inherit;font-weight:600;cursor:pointer}
button:hover{background:var(--accent-hover)}
button:focus-visible{outline:${sizeValues["focus-width"]} solid var(--accent);outline-offset:${sizeValues["focus-width"]}}
`;

interface PageText {
  title: string;
  heading: string;
  tone: "" | "positive" | "caution";
  lines: readonly string[];
  confirm: boolean;
}

const PAGES: Record<UnsubscribePage, PageText> = {
  confirm: {
    title: "Unsubscribe",
    heading: "Stop these emails?",
    tone: "",
    lines: [
      "Confirm, and the sender will not email this address again, from any of their mailboxes.",
      "Nothing changes until you press the button.",
    ],
    confirm: true,
  },
  unsubscribed: {
    title: "Unsubscribed",
    heading: "You are unsubscribed",
    tone: "positive",
    lines: ["The sender will not email this address again. You can close this page."],
    confirm: false,
  },
  invalid: {
    title: "Link not working",
    heading: "This unsubscribe link does not work",
    tone: "caution",
    lines: [
      "It may have been copied only in part. Open it again from the email, or reply to the email with “stop” and the sender will not write again.",
    ],
    confirm: false,
  },
};

const FORM = `<form method="post"><input type="hidden" name="List-Unsubscribe" value="One-Click"><input type="hidden" name="${CONFIRM_FIELD}" value="${CONFIRM_VALUE}"><button type="submit">Unsubscribe</button></form>`;

/** The full HTML of one page. Its text is fixed: nothing from the request goes in. */
export function renderUnsubscribePage(page: UnsubscribePage): string {
  const text = PAGES[page];
  const heading = text.tone === "" ? "<h1>" : `<h1 class="${text.tone}">`;
  const lines = text.lines.map((line) => `<p>${line}</p>`).join("");
  return [
    '<!doctype html><html lang="en"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="robots" content="noindex, nofollow">',
    `<title>${text.title}</title><style>${STYLE}</style></head>`,
    `<body><main><section aria-labelledby="heading">`,
    heading.replace("<h1", '<h1 id="heading"'),
    `${text.heading}</h1>${lines}${text.confirm ? FORM : ""}`,
    "</section></main></body></html>",
  ].join("");
}
