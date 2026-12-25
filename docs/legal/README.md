# Legal pages

The legal pages of the hosted service. The project site publishes the first three from these files each time it is built.

| File | Published at |
| --- | --- |
| [privacy-policy.md](privacy-policy.md) | `/privacy/` |
| [terms-of-service.md](terms-of-service.md) | `/terms/` |
| [acceptable-use-policy.md](acceptable-use-policy.md) | `/acceptable-use/` |
| [data-processing-addendum.md](data-processing-addendum.md) | Not published: an outline for a lawyer, for customers who ask for a separate agreement. Section 7 of the terms covers the basics. |

**No lawyer has reviewed these pages.** They were written from the product's plan and code. Have one check them, and the questions below, before you rely on them.

## Values filled in at build time

Text in double curly brackets is filled in when the site is built, so no company detail is kept in this repository:

- `{{company}}`, `{{address}}`, `{{email}}` and `{{law}}` come from the build variables `LEGAL_NAME`, `LEGAL_ADDRESS`, `LEGAL_EMAIL` and `LEGAL_LAW` ([docs/deploy.md](../deploy.md), "The site"). A build without them shows a visible gap, and the deploy command refuses it.
- `{{product}}` and `{{repository}}` come from the brand config.
- Names in capitals, such as `{{PAGE_CACHE_DAYS}}`, are policy numbers from [CONSTANTS.md](../plan/CONSTANTS.md).

When what the product stores, or who handles it, changes, change these pages and their "Last updated" date in the same pull request.

## Self-hosted copies

These pages are for the hosted service. Whoever runs their own copy is responsible for their own legal pages. They may adapt these, but the pages give them no rights or duties.

## Questions for the reviewing lawyer

1. The liability limit, the exclusions, the cover for claims and the refund rule in the terms.
2. Whether section 7 of the terms is enough as a data processing agreement, or the addendum must be finished.
3. Which privacy laws apply (for example GDPR, UK GDPR, CCPA), whether they need sections of their own, and whether an EU or UK representative is needed.
4. Whether keeping do-not-contact hashes after a workspace closes is allowed, and on what basis.
5. Which markets need consent before a first email, and whether to ban purchased lists outright.
