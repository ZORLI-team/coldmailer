# Acceptable use policy

> **DRAFT: not legal advice; requires review before publication.** Written from the product's plan and code for a qualified lawyer to review. Do not publish, link or rely on it until that review is done. Placeholders are in `[square brackets]`.

Last updated: `[date of publication]`

This policy is part of the [terms of service](terms-of-service.md). It applies to everyone in a workspace, to API keys and to AI agents acting for them. The service is built for small volumes of researched, relevant, one-to-one business email. If you want to send bulk mail, this is the wrong tool.

## 1. Cold email rules

Every email you send through the service must meet all of these rules.

### Who you may email

1. **Business contacts only.** Write to people at their work address about something relevant to their role and company. Free-mail addresses are excluded by default; do not turn that off to reach consumers.
2. **A lawful basis for each person.** You must have a lawful basis to contact each person under the law that applies to them and to you. In some places that means consent first (for example Canada under CASL, and individuals and sole traders in much of the EU and in the UK). `[Lawyer to confirm per market.]`
3. **No purchased or harvested lists from banned sources.** Do not import or email addresses that you:
   - bought, rented or traded from a list seller, unless the seller can show the people agreed to be contacted by third parties like you and the law where they are allows it `[lawyer to confirm whether to forbid purchased lists entirely]`;
   - got by harvesting or scraping where the site's terms forbid it, or by generating guesses at random ("dictionary attacks");
   - took from a source whose terms forbid this use, such as a platform that bans exporting its members' contact details;
   - know belong to someone who has asked not to be contacted, or to a role inbox that receives mail for many people (for example `info@` or `sales@`) when you are writing to a person.
4. **Keep the source.** The service records where each address came from and when it was checked. Do not hide or falsify it.

### What every email must contain

5. **A working opt-out.** Every cold email carries a one-click unsubscribe link and an "unsubscribe" mailto in its headers, and an opt-out line in the body (by default: "If this isn't relevant, reply 'stop' and I won't write again"). Do not remove, hide or break them. A campaign cannot launch without an opt-out line.
6. **Your postal address.** Include a valid physical postal address for your business. A campaign cannot launch without one.
7. **Who you are.** The sender name, from address and reply-to must identify you or your business truthfully.
8. **Honest subject and body.** The subject must reflect the message. Do not pretend to be replying to an earlier conversation that did not happen ("Re:" or "Fwd:" tricks), invent claims about the recipient, or hide that the message is a commercial offer where the law requires saying so.

### Respecting opt-outs

9. **Stop at once.** A click on the unsubscribe link puts the address on the do-not-contact list immediately, and no one in any workspace will email it through the service again. A reply asking to stop is suppressed the same way when the service recognises it; when the service is unsure, it asks a person in your workspace, who must mark it as an unsubscribe without delay. Do not re-add anyone who opted out under another address, mailbox or workspace, and do not ask them to confirm.
10. **Delete on request.** When a person asks to be deleted, use the delete-person action; it keeps only a hash of their address so they are not contacted again. Also delete any copy you sent to your CRM.

### Volume and reputation

11. **Human volume.** Do not try to get around the sending limits (daily caps per mailbox, ramp-up for new mailboxes, spacing between sends, working-hours windows, mailboxes per sending domain), for example by adding mailboxes or domains only to send more.
12. **Bounces.** Mailboxes pause when bounces pass the limit. Fix your list before resuming; do not resume repeatedly to push through.
13. **Your own domains and mailboxes.** Send only from mailboxes and domains you own or are authorised to use, with valid SPF, DKIM and DMARC.

### Tracking

14. Open and click tracking is off by default. If you turn it on, you are responsible for any notice or consent it needs where your recipients are. The service never tracks opens for recipients in France; do not try to change that.

## 2. Content you may not send or store

- Anything illegal, fraudulent, deceptive or defamatory, or that infringes someone's rights.
- Phishing, malware, or links that hide where they go.
- Content that harasses, threatens or discriminates.
- Sensitive personal data about recipients (health, religion, sexual life, political opinions, criminal records and similar) unless the law allows it and it is essential to your message.
- Offers for products or services that are illegal where you or the recipient are, `[and any categories the operator chooses to ban, for example adult content, gambling, weapons, payday loans, crypto investment schemes]`.

## 3. Misuse of the service

- Do not resell the hosted service, or let others use your workspace outside your business `[agency use: one workspace per client is allowed]`.
- Do not probe, scan or test the service's security without our written permission; report issues to `[security email]`.
- Do not overload the service, get around rate limits or quotas, or reverse engineer the hosted service (the open-source code is yours to read and run under its licence).
- Do not use the research features to collect personal data beyond what your outreach needs, or ignore robots.txt (the service honours it; do not try to bypass it).
- Do not use connected AI agents to do anything this policy forbids.

## 4. Enforcement

We may investigate suspected breaches, pause sending, mailboxes, campaigns or workspaces, remove content, and close accounts, as the [terms of service](terms-of-service.md) describe. Repeated or serious breaches end the account. We may report illegal activity to the authorities.

## 5. Reporting abuse

If you received unwanted email sent through the service, use the unsubscribe link in it first. To report abuse, write to `[abuse email]` with the full message and its headers.

## Questions for the reviewing lawyer

1. Whether to ban purchased lists outright rather than allow narrowly documented ones.
2. The list of banned industries and offers.
3. Which markets need consent before the first email, and whether the product should block sending to them by default.
4. Whether role addresses (`info@`, `sales@`) should be allowed when writing to a company rather than a person.
