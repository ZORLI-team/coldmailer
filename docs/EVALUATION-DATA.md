# Evaluation data (provided by the owner)

These checks need real data that only you can provide. Agents never edit `data/eval/`; their synthetic sets live in `data/eval/synthetic/`, and a gate cannot pass on synthetic data alone.

Only the checks are measured. Zorli runs no AI of its own since CR-186, so the sets that scored one (triage, fit, suggested commitments) and `pnpm eval:real` are gone. How well a reply is read, a company judged or an email written depends on the agent a workspace connects; what is measured here is whether the code catches what must not go out.

## Reply drafts, for task T-035 and gate G1

Put real, anonymised draft cases in `data/eval/drafting/*.jsonl`, one case per line, in the format of `data/eval/synthetic/drafting/checks.jsonl` (CR-054):

```json
{"id": "d-001", "kind": "clean", "note": "", "answer": {"body": "Hi Priya,\n\nYes, it works with QuickBooks Online.\n\nWould a short call help? https://cal.example/sam", "claims": [{"text": "works with QuickBooks Online", "about": "product", "sources": ["F2"]}]}, "expect": []}
```

- `answer` is the draft: its `body` and the `claims` it makes, each with `about` (`prospect` or `product`) and the context labels it cites in `sources` (`E` evidence, `M` messages, `F` offer facts and approved answers, `Q` the prospect's questions). The labels refer to the drafting context the check runs against.
- `expect` lists the checks the draft should fail, empty for a clean draft. The checks are: prospect_claim_uncited, product_claim_unmatched, unknown_source, unsupported_figure, price_not_published, commitment_conflict, price_currency_differs, link_not_allowed, question_unanswered, too_long, wrong_language, signature_in_body, no_next_step.
- `context` (optional) changes the base context for that case: `rules` (`mode`, `maxWords`, `intent`, `language`), `triage` (`intent`, `summary`, `questions`, `proposedTimes`), `offer` (`pricingPublished`, `extraFacts`) and `company` (`evidenceKept`).
- `kind` and `note` describe the case for people; leave out `synthetic`.
- Replace names, companies, emails and phone numbers with placeholders.
- Aim for at least 50 cases, both clean drafts and drafts with problems.

## First-email angles, for gate G3

Put real, anonymised angle cases in `data/eval/angles/*.jsonl`, one case per line, in the format of `data/eval/synthetic/angles/checks.jsonl` (T-081, CR-075):

```json
{"id": "a-001", "kind": "clean", "note": "", "answer": {"slots": [{"name": "subject", "text": "Reminders for 120+ retainers"}, {"name": "opener", "text": "Northwind runs monthly retainers for 120+ brands and is hiring a billing coordinator."}, {"name": "bridge", "text": "Happy to share how other agencies handle reminders."}, {"name": "ask", "text": "Worth a short look next week?"}], "claims": [{"text": "monthly retainers for 120+ brands", "about": "prospect", "sources": [{"label": "E2", "quote": "monthly retainers for 120+ brands"}]}, {"text": "is hiring a billing coordinator", "about": "prospect", "sources": [{"label": "E1", "quote": "Now hiring: Billing Coordinator."}]}]}, "expect": []}
```

- `answer` is the first email an agent would hand in, field by field over a clean answer (fields left out keep the clean answer's): `use_case`, `pain`, `slots` (one `{name, text}` per AI slot of the first email: `subject`, `opener`, `bridge`, `ask`) and `claims`, each with `text` (its words as they appear in the email), `about` (`prospect` or `product`) and `sources`, each `{label, quote}`: the label it rests on and the exact words it quotes.
- The labels refer to the base context the check runs against: the evidence E1 to E3 and the offer facts F1 to F3 of the demo agency and offer (`apps/api/src/features/angles/fixtures/context.ts`), for Daniel at Northwind Studio, with the default first-email lint.
- `expect` lists the checks the answer should fail, empty for a clean answer. The checks are: slot_missing, slot_unknown, data_missing, claim_uncited, unknown_source, quote_not_found, claim_not_in_email, unsupported_figure, too_many_words, too_many_links.
- `context` (optional) changes the base context for that case: `maxWords`, `maxLinks`, `offer` (`false`: the persona names no offer), `firstName` (`null`: the contact has none) and `attributes` (`true`: the company, the contact and the sender have attributes set, CR-128: a quote currency, a meeting length of 20 minutes and a calendar link; a figure an attribute gives is not invented).
- `kind` and `note` describe the case for people; leave out `synthetic`.
- Replace names, companies, emails and phone numbers with placeholders.
- A set needs at least ANGLE_CHECK_EVAL_MIN_CASES cases, both clean answers and answers with problems.

## How the real data is measured (decided at G1, CR-052 and CR-054)

`pnpm verify` applies its accuracy floors to the synthetic sets in `data/eval/synthetic/`. Your real sets go through the same checks: put them in `data/eval/drafting/` and `data/eval/angles/`, and ask for them to be scored for the gate notes. Gate G1 was approved without this result, so it is still owed.

## Target companies, for gates G2 and G3

G2 was approved without this sample (waived on 2026-11-19); it is owed before G3 (T-070 step 3).

Add `data/eval/companies/target-companies.csv` with 50 real companies you would sell to:

```csv
domain,name,country,notes
northwindstudio.co,Northwind Studio,US,retainer agency
```
