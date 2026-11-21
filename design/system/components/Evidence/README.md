# Evidence

Evidence shows a quote saved from a prospect's own pages, highlighted with the marker and numbered so a draft can point to it.

**Parts**

- `ce-evidence`: the row, with `ce-evidence__num` (the number), and `ce-evidence__body` holding `ce-evidence__quote` and `ce-evidence__source`.
- `ce-mark`: the marker highlight. Wrap only the quoted words.
- `ce-ref`: the superscript number inside a draft, linking to the evidence item's `id`. Following it highlights that item (`:target`).
- `ce-evidence__check`: "Quote matches the saved page", shown only after the code check confirms the quote appears verbatim in the stored page.

**Rules**

- The marker is reserved for text copied from a saved source. Never use it for emphasis or warnings.
- Every claim about the prospect in a draft carries a `ce-ref` to its evidence. A draft with an unreferenced claim is not shown for approval.
- The source line names the page and, when it matters, the date it was saved: "Careers page, saved Oct 30".
- Number evidence in the order the draft cites it.

**Tokens:** `marker`, `ink`, `inverse`, `on-inverse`, `ink-secondary`, `accent`, `--font-letter`.
