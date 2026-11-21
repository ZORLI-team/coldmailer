# Letter

A letter sets any email a prospect reads or wrote in the Letter family, so outgoing words never look like interface text.

**Parts**

- `ce-letter`: the body, `letter-body` at 17/27, about 62 characters wide. Paragraphs are `<p>`.
- `ce-letter__subject`: the subject line, in the interface family, above the body.
- `ce-slot`: an AI fill-in inside a template, such as "opener from evidence" or "proof point". Slots appear only in templates, never in a final draft.

**Rules**

- Use Letter for drafts, sent emails, replies and the composer's textarea. Use it nowhere else.
- Templates show slots; drafts show the filled words with `ce-ref` numbers (see Evidence).
- Keep first emails under 120 words, plain text, no links.

**Tokens:** `--font-letter`, `ink`, `accent-tint`, `accent-ink`, `radius-sm`.
