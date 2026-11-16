# Evaluation data (provided by the owner)

Two checks need real data that only you can provide. Agents never edit `data/eval/`; their synthetic sets live in `data/eval/synthetic/`, and a gate cannot pass on synthetic data alone.

## Triage replies, for task T-033 and gate G1

Put real, anonymised replies in `data/eval/triage/*.jsonl`, one reply per line:

```json
{"id": "r-001", "language": "en", "last_sent": "Hi Sam, saw you are hiring a billing coordinator...", "reply": "Not my area, talk to Arjun (arjun@example.com) who runs billing.", "intent": "referral", "return_date": null, "referral_email": "arjun@example.com"}
```

- `intent` is one of: interested, meeting_request, question, objection, not_now, not_interested, out_of_office, referral, wrong_person, unsubscribe, auto_reply.
- Replace names, companies, emails and phone numbers with placeholders.
- Aim for at least 150 replies, each intent at least 5 times.

## Reply drafts, for task T-035 and gate G1

Put real, anonymised draft cases in `data/eval/drafting/*.jsonl`, one case per line, in the format of `data/eval/synthetic/drafting/checks.jsonl` (CR-054):

```json
{"id": "d-001", "kind": "clean", "note": "", "answer": {"body": "Hi Priya,\n\nYes, it works with QuickBooks Online.\n\nWould a short call help? https://cal.example/sam", "claims": [{"text": "works with QuickBooks Online", "about": "product", "sources": ["F2"]}]}, "expect": []}
```

- `answer` is the draft: its `body` and the `claims` it makes, each with `about` (`prospect` or `product`) and the context labels it cites in `sources` (`E` evidence, `M` messages, `F` offer facts and approved answers, `Q` the prospect's questions). The labels refer to the drafting context the check runs against.
- `expect` lists the checks the draft should fail, empty for a clean draft. The checks are: prospect_claim_uncited, product_claim_unmatched, unknown_source, unsupported_figure, price_not_published, link_not_allowed, question_unanswered, too_long, wrong_language, signature_in_body, no_next_step.
- `context` (optional) changes the base context for that case: `rules` (`mode`, `maxWords`, `intent`, `language`), `triage` (`intent`, `summary`, `questions`, `proposedTimes`), `offer` (`pricingPublished`, `extraFacts`) and `company` (`evidenceKept`).
- `kind` and `note` describe the case for people; leave out `synthetic`.
- Replace names, companies, emails and phone numbers with placeholders.
- Aim for at least 50 cases, both clean drafts and drafts with problems.

## How the real data is measured (decided at G1, CR-052 and CR-054)

`pnpm verify` runs offline with stand-ins in place of a model, so its accuracy floors apply to the synthetic sets in `data/eval/synthetic/` only. Your real sets are scored by hand with the real model (staging's Workers AI), outside `pnpm verify`, with the manual command T-049 adds; the result goes in the gate notes. Gate G1 was approved without this result, so it is still owed.

## Target companies, for gate G2

Add `data/eval/companies/target-companies.csv` with 50 real companies you would sell to:

```csv
domain,name,country,notes
northwindstudio.co,Northwind Studio,US,retainer agency
```
