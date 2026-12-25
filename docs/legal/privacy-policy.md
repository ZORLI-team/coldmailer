# Privacy policy

Last updated: 25 December 2026

This policy says what {{company}} ("we") collects when you use the hosted {{product}} service or visit its website, what we hold about the people our customers write to, why, for how long, and who else handles it. It does not cover copies of the open-source software that other people run; they are responsible for their own data.

## 1. Who we are

The service is run by {{company}}, {{address}}. For anything about privacy, write to {{email}}.

## 2. Two groups of people, two roles

| Whose data | What it is | Our role |
| --- | --- | --- |
| **Users**, who sign up and work in a workspace | Name, email, sign-in, workspace membership, plan and credits | We decide why and how it is used (controller) |
| **Prospects**, whom our users research or email | Work email address, name, job title, company, messages exchanged, public pages about their company | Our customer decides whom to contact and why (controller). We handle the data on their instructions (processor) |

If you are a prospect and want to know what a sender holds about you, or want it deleted, ask the sender first. Section 9 says how we help.

## 3. What we collect about users

- **Account and workspace.** Name, email address, sign-in records, workspaces, roles and invitations.
- **Billing.** Plan, credit balance and usage. Payments are handled by our billing provider; we do not store card numbers.
- **Connected mailboxes.** The address of each mailbox you connect and the access you grant: Google sign-in tokens, or an SMTP and IMAP password. These secrets are encrypted and are never included in exports.
- **What you create.** Offers, personas, campaigns, sequences, drafts, approvals, settings, API keys (stored only as a hash) and a record of who did what.
- **Agent connections.** If you connect an AI agent, the access you approved and what it does on your behalf.
- **Technical data.** Request logs, kept for a short time for security and to fix faults.

## 4. What we handle about prospects for our customers

- **Company and contact records** that a user imports or finds through research: company name and domain, people's names, job titles and work email addresses, and where each address came from.
- **Research.** Public pages from the company's own website, up to {{RESEARCH_MAX_PAGES}} for each company. We follow each site's robots.txt. From these pages we save short quotes, facts and the notes and drafts that rest on them.
- **Email.** Messages sent from a connected mailbox through the service, and the replies. When we read a connected mailbox, messages that are not in a conversation the service started, and not from a known contact or company, are skipped before anything is stored.
- **Opt-outs.** When someone unsubscribes, bounces or is deleted, we keep a one-way hash of their address on a do-not-contact list, so that no workspace emails them through the service again.
- **Open and click tracking, only if a user turns it on.** It is off by default, and opens are never tracked for recipients we can place in France. When it is on, we record the time, a shortened IP address, country, network and browser type.

## 5. Mail from Google accounts

If you connect a Google mailbox, we ask for permission to read mail, so that we can show replies and keep conversations in step, and to send mail, so that the emails you approve go out from your own address. We use Google data for nothing else.

{{product}}'s use and transfer of information received from Google APIs adheres to the [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy), including the Limited Use requirements. We do not use this data for advertising, do not sell it, and do not use it to create, train or improve AI models. People at our company do not read it unless you ask us to, or unless security or the law requires it.

You can disconnect a mailbox in the app, or remove our access in your [Google account](https://myaccount.google.com/permissions), at any time.

## 6. AI agents

We run no AI model. Research, first emails and reply drafts are written by the AI agent that you connect with your own account, for example Claude, ChatGPT or Cursor. To do that work the agent reads data in your workspace, which can include prospect data and email text. That data goes to the agent's provider under your own agreement with them. We send nothing to an AI provider unless you connect an agent. No email that an agent writes is sent until a person approves it.

## 7. Why we use data

| Purpose | Legal basis |
| --- | --- |
| Providing the service, support and service emails | Our contract with you |
| Billing and tax records | Our contract with you, and legal obligation |
| Security, preventing abuse and enforcing our rules | Our legitimate interest in a safe service |
| Handling prospect data for a customer | The customer's instructions. The customer needs a legal basis of its own |

We do not sell personal data, we do not run a shared contact database, and we do not use one customer's prospect data for another customer.

## 8. Who else handles data

| Provider | What for | When |
| --- | --- | --- |
| Cloudflare | Hosting, database, file storage and reading public web pages | Always |
| BuildBase | Sign-in, workspaces, roles, billing, credits and notifications | Always |
| Google, or your SMTP and IMAP host | Sending and reading mail in the mailboxes you connect | Only when you connect a mailbox there |
| Your AI agent's provider | The work described in section 6 | Only when you connect an agent |
| Cal.com or Calendly | Telling the service that a meeting was booked | Only when you connect one |

The last three act on your own account with them. These providers may handle data outside your country, including in the United States. Where the law asks for a safeguard for such a transfer, we rely on the ones in our providers' terms, such as the EU standard contractual clauses. We may also share data when the law requires it, or with a buyer if the business is sold, under this policy.

## 9. Your rights

Depending on where you live, you may have the right to see, correct, delete, restrict or object to the use of your data, to receive a copy of it, and to complain to a data protection authority. We answer within one month.

- **Users** can write to {{email}}. Workspace admins can export everything their workspace holds.
- **Prospects** can stop all further email with their mail app's unsubscribe button, or by replying "stop". A sender can delete you from their workspace in one action; only the one-way hash of your address stays, so that you are not emailed again. If you cannot reach the sender, write to {{email}} and we will pass your request on and help them answer it.

## 10. How long we keep data

| Data | How long |
| --- | --- |
| Account data | While your account is open. Write to us to have it deleted |
| Workspace data, including prospect data | Until the customer deletes it, or {{ARCHIVED_WORKSPACE_RETENTION_DAYS}} days after the workspace is closed |
| Saved copies of public web pages | {{PAGE_CACHE_DAYS}} days |
| Open and click records | {{TRACKING_RETENTION_DAYS}} days, unless the workspace chooses another period |
| Workspace export files | {{EXPORT_RETENTION_DAYS}} days |
| Database backups | Up to 30 days |
| Do-not-contact hashes | As long as the service runs, so that an opt-out lasts |
| Billing and tax records | As long as the law requires |

## 11. Cookies

The app sets one cookie, which keeps you signed in, and saves choices such as light or dark theme in your browser. The website sets no cookies. We use no analytics, advertising or tracking services on either.

## 12. Security

Mailbox passwords and tokens are encrypted, each workspace's data is kept apart from the others, and access follows the roles a workspace sets. No system is perfectly secure. If a breach affects your data, we will tell you and the authorities as the law requires.

## 13. Children

The service is for businesses. It is not meant for anyone under 18.

## 14. Changes and contact

We will post changes here, and email workspace owners at least 30 days before an important one takes effect. Questions go to {{email}}.
