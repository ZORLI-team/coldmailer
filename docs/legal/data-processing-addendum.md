# Data processing addendum (outline)

> **DRAFT: not legal advice; requires review before publication.** This is an outline, not a finished agreement. A qualified lawyer must write the clauses before it is offered to customers. Placeholders are in `[square brackets]`.

This addendum ("DPA") would form part of the [terms of service](terms-of-service.md) between `[Operator legal name]` ("processor") and the customer ("controller") for personal data the hosted service processes on the customer's behalf. It does not apply to self-hosted copies, where the hosted operator processes nothing.

## 1. Parties and roles

- Customer: controller of prospect and contact data in its workspace.
- Operator: processor of that data; controller of users' own account and billing data (covered by the [privacy policy](privacy-policy.md), not this DPA).
- Agencies: where an agency runs a workspace for a client, `[lawyer to decide whether the agency is processor to the client, and how the chain is documented]`.

## 2. Definitions

`[Personal data, processing, data subject, personal data breach, sub-processor, applicable data protection law (GDPR, UK GDPR, Swiss FADP, CCPA/CPRA as needed), Standard Contractual Clauses.]`

## 3. Instructions

The customer's instructions are the terms, this DPA, and what the customer does in the service (imports, research, drafts, sends, settings, exports and deletions). The operator processes the data only on those instructions, unless the law requires otherwise, and tells the customer if it believes an instruction breaks the law.

## 4. Description of processing (Annex I)

| Item | Content |
| --- | --- |
| Subject matter | Providing the hosted service under the terms |
| Duration | The term of the agreement, plus the return and deletion period in section 11 |
| Nature and purposes | Storing, researching, scoring, drafting with AI, sending and receiving business email, tracking opens and clicks when the customer turns it on, suppression, export and deletion |
| Categories of data subjects | The customer's prospects and their colleagues; people who reply or are referred; the customer's members (where they appear in the data) |
| Categories of personal data | Names, work email addresses, job titles, company details; where each address came from and when it was checked; email messages and replies; quoted snippets from public company web pages; AI-written angles, fit notes and drafts; for tracking, if on: time, shortened IP address (24 bits IPv4, 48 bits IPv6), country, network number, user agent and a machine-or-person label; one-way hashes of suppressed addresses |
| Special categories | None intended. The customer must not import them (acceptable use policy, section 2). |
| Frequency | Continuous |
| Retention | As set by the customer, with these defaults: research page cache `[30]` days (PAGE_CACHE_DAYS); tracking events `[365]` days (TRACKING_RETENTION_DAYS, set per workspace); internal event log `[365]` days (EVENT_RETENTION_DAYS, ids and hashes only); workspace export files `[7]` days (EXPORT_RETENTION_DAYS); suppression hashes for the life of the service |

## 5. Confidentiality

Everyone who can access the data is bound to confidentiality. `[Operator staff access policy: who, when and how access to customer data is approved and logged.]`

## 6. Security measures (Annex II)

Draft list, from what the product does; the lawyer and the operator should confirm each item and add organisational measures.

- Mailbox tokens, passwords and provider keys encrypted at rest with AES-256-GCM, using a per-account data key wrapped by an instance master key; never included in exports or logs.
- Every database query scoped to a single workspace by the data layer.
- Role-based access inside each workspace; who can see which mailboxes follows the workspace's visibility rules.
- Exports and person deletions need a recent sign-in and are recorded in the audit log.
- API keys shown once and stored only as a hash; outgoing webhooks signed with HMAC-SHA256.
- Logs and the internal event log carry ids, counts and hashes, never message bodies or addresses.
- Personal mail in connected mailboxes is skipped before storage.
- Open and click tracking off by default; IP addresses shortened before storage; opens never tracked for recipients in France.
- Tracked links point to destinations stored server-side, so tracking domains cannot be used as open redirects.
- No outside analytics, scripts or fonts.
- `[Operator measures: staff access, device security, incident response, backups and restore testing, vulnerability management, penetration testing.]`

## 7. Sub-processors (Annex III)

General authorisation for the sub-processors below, with `[30]` days' notice of changes at `[link]` and a right to object `[mechanism]`.

| Sub-processor | Service | Data | When used |
| --- | --- | --- | --- |
| Cloudflare, Inc. | Hosting, database (D1), storage (R2, KV), queues, workflows, Workers AI, AI Gateway, custom hostnames for tracking domains | All customer data | Always |
| BuildBase `[legal entity]` | Sign-in, workspaces, roles, billing, credits, notifications, agent sign-in | Members' names and emails; notification text | Always |
| Google LLC (Gmail API) | Sending and reading mail | Messages and addresses in connected Gmail mailboxes | Only for mailboxes the customer connects |
| Microsoft Corporation (Microsoft Graph) | Sending and reading mail | Messages and addresses in connected Microsoft 365 mailboxes | Only for mailboxes the customer connects |
| Exa Labs `[entity]` | Company discovery | Search queries about companies | Off unless the customer enables it with its own key |
| Hunter `[entity]` | Finding work email addresses | Company domains and people's names | Off unless the customer enables it with its own key |
| ZeroBounce `[entity]` | Checking email addresses | Email addresses | Off unless the customer enables it with its own key |
| HubSpot, Inc. | CRM sync | Companies, contacts, deals | Off unless the customer connects it |
| Other model providers (for example Anthropic, OpenAI, OpenAI-compatible services) | AI research and drafting | Prompts, which can include prospect data and email text | Off unless the customer adds its own key |
| Slack Technologies | Notifications | Notification text | Off unless the customer adds a webhook |

`[Lawyer to decide whether the optional services and the customer's own mail providers belong on this list or are the customer's own processors under its own contracts, since each runs on the customer's account or key.]`

## 8. Data subject requests

The service lets the customer answer requests itself: export the whole workspace as a file (every table, with a manifest), and delete a person everywhere in the workspace in one action (contact, messages, evidence, drafts, tracking events, and the related webhook deliveries; only a one-way hash of each address is kept on the do-not-contact list). Copies in the customer's own CRM are outside the service and must be deleted there. The operator forwards requests it receives to the customer `[within N days]` and helps where the customer cannot act alone.

## 9. Personal data breaches

The operator notifies the customer without undue delay, and within `[48]` hours of becoming aware, with what is known, and updates as it learns more. `[Content of the notice; cooperation duties.]`

## 10. Assistance, records and audits

Help with impact assessments and consultations where needed; records of processing; audits by `[providing reports or certifications first, on-site audits on reasonable notice and at the customer's cost]`.

## 11. Return and deletion

During the term, the customer can export and delete at any time. After the term, the operator deletes customer data within `[N]` days, except suppression hashes `[lawyer to confirm the basis for keeping them so opted-out people are not contacted again]` and data the law requires it to keep, and backups, which age out within `[N]` days.

## 12. International transfers

`[Standard Contractual Clauses (modules 2 and 3), UK Addendum, Swiss amendments, or Data Privacy Framework reliance; transfer impact assessment; data location for the hosted service.]`

## 13. US state laws

`[Service provider terms for CCPA/CPRA and similar laws: no selling or sharing, no use outside the business purpose, no combining with other data.]`

## 14. Liability and precedence

`[Liability as in the terms; this DPA wins over the terms on data protection; the Standard Contractual Clauses win over both.]`

## Questions for the reviewing lawyer

1. Controller, processor and sub-processor roles for the optional services and the customer's mail providers.
2. Whether keeping suppression hashes after a workspace closes is allowed, and on what basis.
3. Breach notice period and audit terms.
4. Retention after termination and for workspace export files.
