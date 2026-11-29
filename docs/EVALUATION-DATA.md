# Evaluation data (provided by the owner)

These checks need real data that only you can provide. Agents never edit `data/eval/`; their synthetic sets live in `data/eval/synthetic/`, and a gate cannot pass on synthetic data alone.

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
- `expect` lists the checks the draft should fail, empty for a clean draft. The checks are: prospect_claim_uncited, product_claim_unmatched, unknown_source, unsupported_figure, price_not_published, commitment_conflict, price_currency_differs, link_not_allowed, question_unanswered, too_long, wrong_language, signature_in_body, no_next_step.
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

## First-email angles, for gate G3

Put real, anonymised angle cases in `data/eval/angles/*.jsonl`, one case per line, in the format of `data/eval/synthetic/angles/checks.jsonl` (T-081, CR-075):

```json
{"id": "a-001", "kind": "clean", "note": "", "answer": {"slots": [{"name": "subject", "text": "Reminders for 120+ retainers"}, {"name": "opener", "text": "Northwind runs monthly retainers for 120+ brands and is hiring a billing coordinator."}, {"name": "bridge", "text": "Happy to share how other agencies handle reminders."}, {"name": "ask", "text": "Worth a short look next week?"}], "claims": [{"text": "monthly retainers for 120+ brands", "about": "prospect", "sources": [{"label": "E2", "quote": "monthly retainers for 120+ brands"}]}, {"text": "is hiring a billing coordinator", "about": "prospect", "sources": [{"label": "E1", "quote": "Now hiring: Billing Coordinator."}]}]}, "expect": []}
```

- `answer` is the angle the writer would give, field by field over a clean answer (fields left out keep the clean answer's): `use_case`, `pain`, `slots` (one `{name, text}` per AI slot of the first email: `subject`, `opener`, `bridge`, `ask`) and `claims`, each with `text` (its words as they appear in the email), `about` (`prospect` or `product`) and `sources`, each `{label, quote}`: the label it rests on and the exact words it quotes.
- The labels refer to the base context the check runs against: the evidence E1 to E3 and the offer facts F1 to F3 of the demo agency and offer (`apps/api/src/features/angles/fixtures/context.ts`), for Daniel at Northwind Studio, with the default first-email lint.
- `expect` lists the checks the answer should fail, empty for a clean answer. The checks are: slot_missing, slot_unknown, data_missing, claim_uncited, unknown_source, quote_not_found, claim_not_in_email, unsupported_figure, too_many_words, too_many_links.
- `context` (optional) changes the base context for that case: `maxWords`, `maxLinks`, `offer` (`false`: the persona names no offer), `firstName` (`null`: the contact has none) and `attributes` (`true`: the company, the contact and the sender have attributes set, CR-128: a quote currency, a meeting length of 20 minutes and a calendar link; a figure an attribute gives is not invented).
- `kind` and `note` describe the case for people; leave out `synthetic`.
- Replace names, companies, emails and phone numbers with placeholders.
- A set needs at least ANGLE_CHECK_EVAL_MIN_CASES cases, both clean answers and answers with problems.

## Suggested commitments (CR-131, CR-133)

Put real, anonymised sent messages in `data/eval/accounts/*.jsonl`, one case per line, in the format of `data/eval/synthetic/accounts/suggestions.jsonl` without `answer` (the real model answers):

```json
{"id": "s-001", "kind": "missed_discount", "message": "Hi Raj,\n\nAs agreed on the call, the usual discount applies to your first order.\n\nBest, Sam", "expect": [{"kind": "discount", "text": "the usual discount applies to your first order"}]}
```

- `message` is the email we sent; `recorded` (optional) what the company's account already holds or was already suggested, each `{text, value}`, where `value` is null or a figure (`{"type": "price", "currency": "USD", "amount": 49, "period": "month"}`, `{"type": "discount", "percent": 10}` or `{"type": "term", "term": "price_lock_months", "amount": 12}`).
- `expect` lists the suggestions that should come out, in order, each with its `kind` (price, discount, term, promise or next_step) and the sentence's exact words; empty when the message commits to nothing new, or when the fixed rules already read everything it commits to.
- `kind` and `note` describe the case for people; leave out `synthetic`.
- Replace names, companies, emails and phone numbers with placeholders.
- A set needs at least COMMITMENT_SUGGESTION_EVAL_MIN_CASES cases, both with and without suggestions; COMMITMENT_SUGGESTION_EVAL_ACCURACY_MIN of them should come out exactly right.

`pnpm verify` runs only the synthetic set (`apps/api/src/features/accounts/suggest-eval.test.ts`). Offline the model's answer is scripted (`answer`, in the prompt's schema), so that set checks the pipeline around the model: the strict answer schema, what the fixed rules already read, what the account already knows, and the narrowing (only sentences in the message, never a question, each once, at most COMMITMENT_SUGGESTIONS_PER_MESSAGE_MAX). `pnpm eval:real` scores your set with the real model, below; it never uses an `answer` a case carries.

## Running `pnpm eval:real`

`pnpm eval:real` (decided at G2, CR-073) scores your sets in `data/eval/` with the real model, staging's Workers AI, outside `pnpm verify`. It lives in `apps/api/src/features/fit/eval/real/` and is started by `scripts/eval-real/run.mjs`. Run it from your own shell with two settings, never stored in a Worker or a file (D-024):

- `CLOUDFLARE_ACCOUNT_ID`: the Cloudflare account staging runs on.
- `CLOUDFLARE_API_TOKEN`: a token that may use Workers AI on that account.

```sh
CLOUDFLARE_ACCOUNT_ID=<account> CLOUDFLARE_API_TOKEN=<token> pnpm eval:real
```

- `EVAL_MODEL` (optional) picks the Workers AI model; otherwise the built-in default is used.
- Options: `--only=triage,drafting,fit,angles,suggestions` (some parts only, for example `--only=suggestions`), `--limit=<n>` (the first n cases of each set), `--json` (the results as JSON after the report), `--synthetic` (the synthetic sets, as a smoke test; never a gate result).
- It reads `data/eval/triage/*.jsonl`, `data/eval/drafting/*.jsonl`, `data/eval/fit/personas.json` with `data/eval/fit/*.jsonl`, `data/eval/angles/*.jsonl` and `data/eval/accounts/*.jsonl`. A set with no files is reported as "no set" and asks the model nothing. Paste the printed report into the gate notes.
- Angles (T-081, CR-075): the report gives the angle checker's accuracy on your labelled cases (code, no model), and, for each case's context, how many first emails the model writes with the angle writer's own prompt that pass every check first time, after the one regeneration, or end flagged (with the checks that failed on the last try, and how often no answer came back in shape).
- Suggested commitments (CR-133): each sent message goes through the pipeline the Worker runs after a message is sent (the fixed rules, the model with the prompt `accounts.commitments.suggest.v1` and its strict schema, asked again once when invalid, then the narrowing), and the report gives how many came out exactly as labelled, how often no answer came back in shape (scored as no suggestions), and each miss. With `--synthetic` it reads `data/eval/synthetic/accounts/`, ignoring the scripted answers.

## How the real data is measured (decided at G1, CR-052 and CR-054)

`pnpm verify` runs offline with stand-ins in place of a model, so its accuracy floors apply to the synthetic sets in `data/eval/synthetic/` only. Your real sets are scored by hand with the real model (staging's Workers AI), outside `pnpm verify`, with the manual command T-049 adds; the result goes in the gate notes. Gate G1 was approved without this result, so it is still owed.

## Target companies, for gates G2 and G3

G2 was approved without this sample (waived on 2026-11-19); it is owed before G3 (T-070 step 3).

Add `data/eval/companies/target-companies.csv` with 50 real companies you would sell to:

```csv
domain,name,country,notes
northwindstudio.co,Northwind Studio,US,retainer agency
```
