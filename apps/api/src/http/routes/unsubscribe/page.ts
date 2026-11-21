/**
 * The unsubscribe pages `/u/{token}` answers: the confirm page (GET, which
 * never suppresses), the page after unsubscribing, and the page for a link
 * that does not work. Self-contained HTML with no script and no outside
 * request (CL-SEC-06): colours, type and spacing are the design system's
 * tokens (design/system/tokens.json), light or dark from the reader's
 * system setting. Nothing from the request is written into the page.
 */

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

const STYLE = `
:root{color-scheme:light dark;--page:#f3f5f8;--panel:#ffffff;--line:#dce1e7;--ink:#18212b;--ink-2:#4a5563;--accent:#2350c8;--accent-hover:#183c9e;--on-accent:#ffffff;--positive:#145c40;--caution:#9a3412}
@media (prefers-color-scheme:dark){:root{--page:#11161d;--panel:#18202a;--line:#2c3744;--ink:#e8edf3;--ink-2:#a9b4c1;--accent:#8da9f5;--accent-hover:#a9bff8;--on-accent:#0e1520;--positive:#7fd1a8;--caution:#f2a779}}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;background:var(--page);color:var(--ink);font-family:"Hanken Grotesk",system-ui,-apple-system,"Segoe UI",sans-serif;font-size:14px;line-height:20px}
main{max-width:480px;margin:0 auto;padding:40px 16px}
section{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:32px 28px}
h1{margin:0 0 12px;font-size:24px;line-height:30px;font-weight:700}
p{margin:0 0 16px;color:var(--ink-2)}
p:last-child{margin-bottom:0}
.positive{color:var(--positive)}
.caution{color:var(--caution)}
button{min-height:44px;padding:0 16px;border:0;border-radius:8px;background:var(--accent);color:var(--on-accent);font:inherit;font-weight:600;cursor:pointer}
button:hover{background:var(--accent-hover)}
button:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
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
