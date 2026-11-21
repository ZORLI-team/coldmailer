# Legal page drafts

> **DRAFT: not legal advice; requires review before publication.** These pages were written from the product's plan and code, not by a lawyer. A qualified lawyer in each place the service is offered must review and change them before any of them is published, linked from the app or relied on.

This folder holds first drafts of the legal pages for the hosted service, and notes for people who run their own copy.

| File | What it is |
| --- | --- |
| [privacy-policy.md](privacy-policy.md) | Privacy policy: what the hosted service stores about its users and about the people they write to, why, for how long, and who else handles it. |
| [terms-of-service.md](terms-of-service.md) | Terms of service for the hosted service. |
| [acceptable-use-policy.md](acceptable-use-policy.md) | Acceptable use policy, including the cold email rules every user must follow. |
| [data-processing-addendum.md](data-processing-addendum.md) | Outline of a data processing addendum (DPA) and the sub-processor list. |

## How to read these drafts

- Text in square brackets, such as `[Operator legal name]`, is a placeholder a person fills in. Nothing in square brackets is a fact yet.
- Each draft ends with "Questions for the reviewing lawyer": open points the drafts could not settle.
- The facts about the product (what is stored, defaults, retention, sub-processors) come from `docs/PRD.md`, `docs/REFERENCE.md`, `docs/plan/DECISIONS.md`, `docs/plan/CONSTANTS.md` and the code as of 2026-11-19. If the product changes, these drafts must change with it.
- Numbers that a workspace or instance can change (such as how long tracking events are kept) are given with their default and the name of the setting in `docs/plan/CONSTANTS.md`.

## Hosted service and self-hosting

The product is open source (AGPL-3.0 for the apps, decision D-015) and runs in two ways:

- **Hosted service.** `[Operator legal name]` runs the product for customers. These drafts are written for this case. The customer (the workspace owner) decides whom to email and why; for the prospect data in a workspace, the customer is the controller and the operator is its processor. For its own customers' account and billing data, the operator is the controller.
- **Self-hosted.** A person or company deploys the product to their own Cloudflare account with their own BuildBase organization. The hosted operator receives none of their data. The self-hoster is responsible for their own legal pages; they may adapt these drafts, but the drafts are not written for them and give them no rights or duties.
