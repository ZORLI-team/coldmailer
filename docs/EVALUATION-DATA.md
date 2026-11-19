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

## Fit cases, for task T-049

Put the persona(s) in `data/eval/fit/personas.json` and real labelled companies in `data/eval/fit/*.jsonl`, in the format of `data/eval/synthetic/fit/` (CR-073). `personas.json` maps a key you choose to a persona:

```json
{"agency-finance": {"name": "Agency finance lead", "industries": ["Marketing agencies"], "employeesMin": 20, "employeesMax": 200, "locations": ["US", "UK"], "signals": ["Hiring for billing"], "keywords": ["monthly retainer"], "negatives": ["debt recovery"], "pains": ["Chasing late invoices by hand"], "disqualifiers": ["in-house collections team"], "threshold": 60}}
```

Each line of a `.jsonl` file is one company:

```json
{"id": "fit-001", "persona": "agency-finance", "company": {"name": "Northwind Studio", "domain": "northwindstudio.co", "employees": 60, "industry": "Marketing agency", "location": "Leeds, UK", "brief": "Creative studio of about 60 people running monthly retainers, now hiring a billing coordinator."}, "expect": {"fit": true, "rule": null}}
```

- `persona` is a key of `personas.json`. Persona lists may be left out (empty); `employeesMin` and `employeesMax` may be `null`; `threshold` defaults to FIT_THRESHOLD_DEFAULT.
- `company`: `name`, `domain` and `brief` (what research wrote about the company) are required; `employees`, `industry` and `location` (what an import named) may be `null`. `facts` (optional) holds research's fields: `whatTheyDo`, `whoTheyServe`, `teamSize`, `locations`, `hiring`, `tools`, `signals`.
- `expect.fit` is whether the company fits. `expect.rule` (optional) is the hard rule that should turn it away: `size`, `region` or `disqualifier`, or `null` for none; leave it out to check only accept or reject.
- `note` (optional) describes the case for people; leave out `synthetic`.
- A set needs at least FIT_EVAL_MIN_COMPANIES companies, with at least FIT_EVAL_MIN_PER_KIND that fit and that do not. Briefs come most easily from research runs on staging.

## Running `pnpm eval:real`

`pnpm eval:real` (decided at G2, CR-073) scores your sets in `data/eval/` with the real model, staging's Workers AI, outside `pnpm verify`. It lives in `apps/api/src/features/fit/eval/real/` and is started by `scripts/eval-real/run.mjs`. Run it from your own shell with two settings, never stored in a Worker or a file (D-024):

- `CLOUDFLARE_ACCOUNT_ID`: the Cloudflare account staging runs on.
- `CLOUDFLARE_API_TOKEN`: a token that may use Workers AI on that account.

```sh
CLOUDFLARE_ACCOUNT_ID=<account> CLOUDFLARE_API_TOKEN=<token> pnpm eval:real
```

- `EVAL_MODEL` (optional) picks the Workers AI model; otherwise the built-in default is used.
- Options: `--only=triage,drafting,fit` (some parts only), `--limit=<n>` (the first n cases of each set), `--json` (the results as JSON after the report), `--synthetic` (the synthetic sets, as a smoke test; never a gate result).
- It reads `data/eval/triage/*.jsonl`, `data/eval/drafting/*.jsonl`, and `data/eval/fit/personas.json` with `data/eval/fit/*.jsonl`. Paste the printed report into the gate notes.
- It does not score angles yet: T-081 adds them (CR-075). Until then, score 20 to 30 real first emails by hand and put the result in the gate notes.

## How the real data is measured (decided at G1, CR-052 and CR-054)

`pnpm verify` runs offline with stand-ins in place of a model, so its accuracy floors apply to the synthetic sets in `data/eval/synthetic/` only. Your real sets are scored by hand with the real model (staging's Workers AI), outside `pnpm verify`, with the manual command T-049 adds; the result goes in the gate notes. Gate G1 was approved without this result, so it is still owed.

## Target companies, for gates G2 and G3

G2 was approved without this sample (waived on 2026-11-19); it is owed before G3 (T-070 step 3).

Add `data/eval/companies/target-companies.csv` with 50 real companies you would sell to:

```csv
domain,name,country,notes
northwindstudio.co,Northwind Studio,US,retainer agency
```
