# Privacy policy

> **DRAFT: not legal advice; requires review before publication.** Written from the product's plan and code for a qualified lawyer to review. Do not publish, link or rely on it until that review is done. Placeholders are in `[square brackets]`.

Last updated: `[date of publication]`

This policy explains what `[Operator legal name]` ("we") collects when you use the hosted `[Product name]` service, what we collect about the people our customers write to, why, how long we keep it, and who else handles it. It does not apply to copies of the open-source software that other people run themselves; they are responsible for their own data.

## 1. Who we are

`[Operator legal name]`, `[registered address]`, `[company number]`. Privacy contact: `[privacy email]`. `[EU or UK representative, if required]`. `[Data protection officer, if required]`.

## 2. Two groups of people, two roles

| Whose data | Examples | Our role |
| --- | --- | --- |
| **Users**: people who sign up and work in a workspace | Name, email, sign-in, workspace membership, plan and credits | We decide why and how it is used (controller). |
| **Prospects and contacts**: people our users research or email | Work email address, name, job title, company, messages exchanged, public pages about their company | Our customer decides whom to contact and why (controller). We process it on their behalf under our data processing addendum (processor). |

If you are a prospect and want to know what a sender holds about you, or want it deleted, ask the sender; section 9 explains how we help.

## 3. What we collect about users

- **Account and workspace data.** Name, email address, sign-in records, workspaces, roles and invitations. Sign-in, workspaces, roles, billing, credits and notifications are provided by BuildBase (section 7).
- **Billing data.** Plan, credit balance and usage. Card details are handled by BuildBase's payment provider `[confirm provider]`; we do not store card numbers.
- **Connected mailboxes.** The address of each mailbox you connect and the access you grant (Google or Microsoft sign-in tokens, or an SMTP and IMAP password). These secrets are encrypted (AES-256-GCM with a per-account key) and are never included in exports.
- **What you create.** Offers, personas, templates, campaigns, sequences, drafts, approvals, settings, API keys (stored only as a hash), webhook endpoints and the record of who did what (audit log).
- **Agent connections.** If you connect an AI assistant through our MCP endpoint, the grant you approved and the actions it takes on your behalf.
- **Technical data.** A sign-in cookie that keeps you signed in (strictly necessary; we set no advertising or analytics cookies), and request logs kept by Cloudflare for security and operation `[confirm log retention]`.

We do not use analytics, advertising or error-tracking services, and the app loads no outside scripts or fonts.

## 4. What we process about prospects for our customers

- **Company and contact records** a user imports from a file or a domain list, or finds through research: company name and domain, people's names, job titles, work email addresses, and where each address came from and when it was checked.
- **Research.** Up to `[8]` public pages per company from the company's own website (RESEARCH_MAX_PAGES), fetched honouring robots.txt and cached for `[30]` days (PAGE_CACHE_DAYS); quoted snippets ("evidence") saved from those pages; and the angles, fit scores and drafts written from them.
- **Email.** Messages sent from a connected mailbox through the product, and replies to them. When we read a connected mailbox, messages that are not in a thread the product started and not from a known contact or company domain are skipped before anything is stored. Personal mail is not kept.
- **Unsubscribes and suppression.** When someone unsubscribes, bounces or is deleted, we keep a one-way hash of their address on a do-not-contact list so they are never emailed or re-imported again.
- **Open and click tracking, only if a user turns it on.** Tracking is off by default and is turned on per campaign, step or link. Open tracking is never applied to recipients in France (TRACKING_BLOCKED_COUNTRIES) and we suggest leaving it off for the EU and UK. When it is on, we record the time, a shortened IP address (the first 24 bits of IPv4 or 48 bits of IPv6; the rest is dropped before storage), country, network number and browser user agent, and use them to label the event as a machine (for example a mail security scanner) or a person. Tracking events are deleted after `[365]` days by default (TRACKING_RETENTION_DAYS, which a workspace can change).

## 5. Why we use data and our legal bases

`[Lawyer to confirm the bases for each jurisdiction.]`

| Purpose | Data | Basis (draft) |
| --- | --- | --- |
| Provide the service you signed up for | Users' account, mailbox and workspace data | Contract |
| Billing and credits | Plan, usage, credits | Contract; legal obligation for tax records |
| Security, abuse prevention and enforcing the acceptable use policy | Sign-in records, audit log, sending health such as bounce rates | Legitimate interests |
| Service emails (sign-in, billing, alerts) | Name, email | Contract |
| Processing prospect data for customers | Section 4 | On the customer's instructions; the customer needs its own basis, commonly legitimate interests for business-to-business outreach |

We do not sell personal data, we do not build a shared contact database, and we do not use one customer's prospect data for another customer. `[Confirm and state whether any customer data is used to train or improve AI models; the product as built does not do this.]`

## 6. AI features

Research, drafting and reply suggestions use AI models. By default these run on Cloudflare Workers AI through Cloudflare AI Gateway. A workspace may instead add its own key for another model provider (for example Anthropic, OpenAI or an OpenAI-compatible service); the workspace's prompts, which can include prospect data and email text, then go to that provider under the workspace's own account with it. Nothing an AI writes is sent without a person approving it, unless a workspace turns on autopilot for a reply type.

## 7. Who else handles data (sub-processors)

| Provider | What for | When |
| --- | --- | --- |
| Cloudflare, Inc. | Hosting, database, file storage, queues, AI models (Workers AI) and AI Gateway, tracking domains | Always |
| BuildBase `[legal entity]` | Sign-in, workspaces, roles, billing, credits, notifications, agent sign-in | Always |
| Google (Gmail) and Microsoft (Microsoft 365) | Sending and reading mail in the mailboxes users connect | Only when a user connects that kind of mailbox; the user's own account with that provider |
| Exa | Company discovery | Only if a workspace turns it on and adds its own key |
| Hunter | Finding work email addresses | Only if a workspace turns it on and adds its own key |
| ZeroBounce | Checking that an email address exists | Only if a workspace turns it on and adds its own key |
| HubSpot | Copying companies, contacts and deals to the workspace's CRM | Only if a workspace turns it on and connects its account |
| Model providers other than Workers AI | AI features (section 6) | Only if a workspace adds its own key |
| Slack | Notifications to a channel | Only if a workspace adds an incoming webhook |
| Any SMTP or IMAP host | Sending and reading mail | Only when a user connects such a mailbox |

The optional services act on the workspace's own account and key. `[Lawyer to decide which of these are our sub-processors and which are third parties the customer engages directly.]` We will give `[30]` days' notice of a new sub-processor at `[link]`.

## 8. International transfers

Cloudflare and BuildBase may process data outside your country, including in the United States. `[Describe transfer safeguards, for example the EU Standard Contractual Clauses and UK Addendum, or the EU-US Data Privacy Framework where a provider is certified. Confirm the data location settings used for the hosted service.]`

## 9. Your rights and how we answer them

Depending on where you live you may have the right to access, correct, delete, restrict or object to the use of your data, to receive a copy, and to complain to a data protection authority.

- **Users** can ask us at `[privacy email]`. Workspace admins can export everything their workspace holds as a file.
- **Prospects** should ask the sender. Every cold email sent through the service carries a one-click unsubscribe link and a reply-to-stop line; unsubscribing stops all further mail from that sender at once. A workspace admin can delete a person everywhere in the workspace in one action: their contact record, messages, evidence, drafts and tracking events are removed and only the one-way hash of their address is kept so they are not emailed again. Copies the workspace has sent to its own CRM (such as HubSpot) must be deleted there. If you cannot reach the sender, write to `[privacy email]` and we will pass the request on and help them answer it.

We answer within `[one month]` `[confirm per law]`.

## 10. How long we keep data

| Data | How long |
| --- | --- |
| Users' account data | While the account is open, then `[period]` |
| Workspace data, including prospect data | Until the customer deletes it or closes the workspace; a closed workspace's data is deleted `[90]` days later (ARCHIVED_WORKSPACE_RETENTION_DAYS) |
| Cached research pages | `[30]` days (PAGE_CACHE_DAYS) |
| Tracking events | `[365]` days by default (TRACKING_RETENTION_DAYS) |
| Internal event log (ids and hashes, not message text) | `[365]` days by default (EVENT_RETENTION_DAYS) |
| Do-not-contact hashes | Kept for as long as the service runs, so an unsubscribed or deleted person is never emailed again |
| Workspace export files | `[7]` days after the export is written, then deleted (EXPORT_RETENTION_DAYS) |
| Billing and tax records | As the law requires, `[period]` |

## 11. Security

Secrets are encrypted at rest; sign-in uses a secure, HTTP-only cookie; every database query is limited to one workspace; access follows roles; exporting and deleting people need a recent sign-in and are recorded in the audit log. No system is perfectly secure; we will tell affected customers and authorities about a breach as the law requires.

## 12. Children

The service is for businesses and is not meant for anyone under `[16]`.

## 13. Changes

We will post changes here and tell users by email `[number]` days before a material change takes effect.

## 14. Contact

`[privacy email]`, `[postal address]`. You may complain to your local data protection authority `[name the lead authority, if any]`.

## Questions for the reviewing lawyer

1. Which privacy laws apply (for example GDPR, UK GDPR, CCPA/CPRA, other US state laws, PIPEDA), and does the policy need region-specific sections?
2. Are the optional, customer-keyed services (Exa, Hunter, ZeroBounce, HubSpot, model providers, Slack, Google, Microsoft) our sub-processors or the customer's own processors?
3. Do we owe prospects a notice of our own (for example under GDPR Article 14), or does the customer's notice cover it?
4. Retention periods marked `[period]`, and whether the export file lifetime (7 days) suits.
5. Whether tracking opens and clicks needs consent in any market beyond France, and whether the defaults should change.
