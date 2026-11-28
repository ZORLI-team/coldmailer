# Real-mail check: does the account's context carry from one person to the next?

A check a person runs on staging with two mailboxes they own. It shows, with real mail rather than demo data, that what was said to one person at a company is used when writing to another person there. Nothing here writes to a real prospect: both sides of the conversation are you.

Time: about 30 minutes, plus waiting for mail to sync.

## What you need

- Staging set up and signed in as an Owner (`https://coldmailer-app.zorli.workers.dev`).
- **Mailbox A**: a Google or Microsoft mailbox you control, connected as the workspace's sending mailbox. Its provider app must be added first ([google.md](../self-hosting/google.md), [microsoft.md](../self-hosting/microsoft.md)).
- **Mailbox B**: a second address you control on a domain that is not mailbox A's. It plays the prospect company. Two addresses on that domain are best (one "manager", one "CEO"); plus-addresses such as `you+ceo@` on the same domain also work.
- A sending domain on mailbox A that passes its checks (Mailboxes > Sending domains), or Sending will stay held.

## Steps

1. **Company and attribute.** Companies > add the company with mailbox B's domain. On its page, under About this company, set **Quote currency** to `USD` (Settings > Attributes defines it if the workspace has not yet).
2. **First conversation, with the manager.** From mailbox A write to the manager address: "Hi, the Growth plan is $49 per user per month, and the price is locked for 12 months. We'll include onboarding at no extra cost."
3. **Check the memory.** Once the thread syncs (Inbox shows it), open the company page. Under What we have told them you should see:
   - a **Price**: $49 per user per month;
   - a **Term**: price locked for 12 months;
   - a **Promise**: onboarding at no extra cost.
     Anything the fixed rules missed appears under Suggested from your sent mail once CR-131 is deployed; Keep or Dismiss it.
4. **The introduction.** From the manager address, reply: "Thanks. Please talk to Sofia, our CEO, she signs off on this." The company page should list **Introduced by …: "Sofia" (no contact yet)** under People.
5. **The CEO writes in.** From the CEO address (display name "Sofia …") write to mailbox A: "Hi, I hear you spoke with my team. What would this cost us?" Check:
   - The thread is filed under the same company (the inbox side panel names it).
   - Sofia is now a contact, and the pending introduction is linked (Introduced by the manager).
6. **The draft keeps the price.** Open Sofia's thread. The reply draft should quote **$49 per user per month** and the **12-month** lock, in **USD**. Open **What this draft relies on**: layer 11 Account lists the commitments made to the manager.
7. **The checker catches drift.** Edit the draft to say "$59 per user per month" and save. It should be flagged (commitment conflict). Change it to "€49" and it should be flagged for a different currency. Change it to "locked for 6 months" and it should be flagged. Put it back to $49 and 12 months: no flag.
8. **Approve** the corrected draft, or discard it. Sending is always a person's click.

## Record the result

Note each step as passed or failed, with a screenshot of anything that failed, the thread's subject and the time. Also note whether BuildBase listed the workspace creator among the members (Settings > Attributes > Whose values shows the names): CR-130 could not confirm this against the real BuildBase.

## Clean up

Archive the test company, and disconnect mailbox B's addresses if they were added as contacts elsewhere. Nothing else needs undoing.
