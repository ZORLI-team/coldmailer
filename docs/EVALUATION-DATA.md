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

## Target companies, for gate G2

Add `data/eval/companies/target-companies.csv` with 50 real companies you would sell to:

```csv
domain,name,country,notes
northwindstudio.co,Northwind Studio,US,retainer agency
```
