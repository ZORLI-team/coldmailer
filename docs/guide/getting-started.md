# Getting started

From signing in for the first time to answering the first reply, one step at a time. Every step can be done in the app, or by your AI agent from the prompt given here (see [Working with your AI agent](working-with-your-agent.md)). Nothing is ever sent until you launch a campaign and approve each first email yourself.

**Home** is the single place that says what is next. Each step there says why it matters, about how long it takes and what to have ready, with a button to the screen that does it and the prompt for your agent. You can come back to Home, and to this guide, at any time: Home's help column (the **Help** row on a phone) links here under **Guides**.

The quickest way in is to connect your AI agent first. Then Home shows **Start from your website**: one prompt with which your agent reads your product page and writes the offer, the persona and a first sequence for you to check. Each step's screen says which step you are on and has a button to the next one; **Finish later** takes you back to Home. The steps below also work one by one.

![Home in a new workspace: the next step, why it matters, how long it takes and what to have ready, and the setup checklist](../screenshots/walkthrough/a06-home-fresh-1280.png)

The whole set-up takes about an hour and a half the first time, most of it waiting for DNS and research. If you are running your own instance, the [self-hosting guide](../self-hosting/README.md) comes first: it ends on the app's **Your instance is ready** page, and this guide starts there.

## Who does what

| You are | You do |
| --- | --- |
| The **instance admin** (whoever ran first-run setup) | Everything below, plus the instance's own settings: **Settings → Deployment**, provider apps shared by every workspace, and agent sign-in. |
| A workspace **owner or admin** | Steps 1 to 11: set the workspace up and run its campaigns. |
| A **member** | Connect your own mailbox, approve first emails in **Review** and answer replies in the **Inbox**. Home shows only your own step. |
| A **reviewer** | Approve first emails and answer replies. Home tells you you are set up and takes you to Review and the Inbox. |

## 1. Sign in and make your first workspace

**Takes** 2 minutes. **Have ready** an email address you can sign in with.

1. Open the app and choose **Continue to sign in**. Sign-in runs on BuildBase: email, a magic link, a social account or a passkey.
2. If you have no workspace yet, Home says **Create your first workspace**. Open the workspace menu at the top of the navigation (at the top of the screen on a phone), choose **Create workspace** and name it after your company. It appears within a few seconds, with its setup steps.
3. Invited to someone else's workspace? Accept the invitation from your email instead; you land on that workspace's Home.

To invite your team later: open the workspace menu, then the workspace's settings, then **Users**, and add each person with a role.

## 2. Connect your AI agent

**Takes** about 2 minutes once agent sign-in is set up. **Have ready** Claude, ChatGPT, Cursor or another MCP client.

Your agent researches companies, writes the first emails and answers the replies. You approve everything before it is sent. While no agent runs, that work waits, and Zorli tells you. An agent can also do most of the steps below for you from the prompts in this guide. Open **Connect an agent** in the navigation, copy the MCP address, and follow the steps for your client. The full walk-through, and what to do if the screen says agent sign-in is not ready, is in [Working with your AI agent](working-with-your-agent.md).

![Connect an agent: the MCP address with Copy, and each client's steps](../screenshots/connect-agent/1280-light.png)

Once you have companies, Home asks you to keep the agent running: put it on a schedule in your AI app, and research and replies no longer wait for you to start it. [Keep it running](working-with-your-agent.md#keep-it-running) has the steps.

## 3. Connect a mailbox

**Why** Cold emails go out from a real mailbox you own, and its replies sync back here. **Takes** about 5 minutes; 30 more the first time an admin adds a Google provider app. **Have ready** the mailbox's sign-in, or its SMTP and IMAP server and password.

1. On Home, choose **Connect a mailbox**.
2. Pick where the mailbox lives: **Google Workspace or Gmail**, or **Any mailbox with SMTP and IMAP**.
3. Google needs a *provider app* first: the OAuth app your mailboxes sign in through. If the choice says none is set up, an admin opens **Settings → Provider apps → Add a provider app**, copies the **Redirect URI** with **Copy**, and follows **Step by step in Google Cloud** beside it. The full steps are in [Google](../self-hosting/google.md).
4. Sign in to the mailbox, or send the sign-in link to the mailbox's owner. For SMTP and IMAP, type the server details and password; they are only ever typed here, never given to an agent.
   On a hosted instance, an SMTP and IMAP mailbox proves it is yours: Zorli sends it a check email and looks for it over IMAP. If it cannot find it (some servers file it under spam), it asks for the 6-digit code in that email. Open the email, type the code, and choose **Connect with this code**; **Send a new code** sends another, a few times an hour.
5. Choose the sending limits. New mailboxes start slowly and warm up by themselves.
6. Add your signature. In **Mailboxes**, **Your signature** is used for every mailbox that has none of its own; a mailbox's menu has **Edit its signature**.

The same menu has **Send me a test**, which sends one email to the address you sign in with (once the domain in step 4 passes), and **Check for new mail now**.

Use a separate domain for cold email, such as `trybrightside.co` instead of `brightside.com`, so your main company email is never put at risk.

![Connect a mailbox: where the mailbox lives](../screenshots/mailbox-connect/provider-1280-light.png)

**Ask your agent:** `In Zorli, start connecting my Google mailbox and give me the sign-in page to open.`

## 4. Add a sending domain

**Why** Mail providers trust a domain whose SPF, DKIM and DMARC records pass; sending waits until they do. **Takes** about 10 minutes, then up to an hour for DNS to update. **Have ready** a sign-in to your DNS host, such as Cloudflare or your registrar.

1. On Home, choose **Add a sending domain**. Type the part after the `@` of your mailbox, such as `trybrightside.co`, and choose **Add and check**.
2. Under **What to fix**, each missing record is shown with where it goes and its value. Choose **Copy value**, add the record at your DNS host exactly as shown, and come back.
3. Open the domain's menu and choose **Check now**. Each record turns **Passing** once DNS has updated.
4. Name your **Main domain** (your everyday email's domain) so it is never used for cold campaigns.

If your DNS is at Cloudflare, save a Cloudflare API token on the same screen and the missing SPF and DMARC records can be written for you. More in [Domains](../self-hosting/domains.md).

![Sending domains: each check, and the record to add with Copy value](../screenshots/sending-domains/1280-light.png)

**Ask your agent:** `In Zorli, add trybrightside.co as a sending domain, tell me which DNS records to set, and check it again once I have.`

### Check that your email reaches the inbox

Passing records do not promise the inbox. Before your first campaign, and now and then after:

1. Connect a mailbox or two of your own at other providers, such as a personal Gmail or Yahoo address (over SMTP and IMAP, with an app password). Leave them out of your campaigns.
2. In **Mailboxes**, open the sending mailbox's menu, choose **Test inbox placement**, pick a sequence and choose **Send placement test**.
3. After about two minutes the same place shows whether each copy landed in the inbox, another Gmail tab or spam.

**Ask your agent:** `In Zorli, test whether email from sam@trybrightside.co reaches the inbox, and tell me where it landed.`

### Say who you are, once

Every cold email needs your real postal address and a way to opt out, and most need your name and company too. Write them once:

1. **Settings → Company details** (Owners and Admins): your company's name, website, email, phone, postal address and opt-out line. Choose **Add a tag** under the opt-out line to put a one-click **unsubscribe link** in it.
2. **Mailboxes**, a mailbox's menu, **Edit sender details**: the name, job title, phone and booking link of the person that mailbox writes as.
3. The same menu, **Edit its signature**: choose **Add a tag** to build it from those details, for example:

   ```text
   {{sender_name}}, {{sender_title}}
   {{our_company}}
   Tel: {{sender_phone?}}
   ```

A tag with a `?` may be empty; its line is then left out. Add your own tags in either place, such as a VAT number or pronouns. When you change a detail, every email from then on has the new one, in campaigns already running too.

![Company details in Settings](../screenshots/settings/company-details-1280-light.png)

## 5. Describe your offer

**Why** Every email argues from your offer, so it only claims what is true. **Takes** about 5 minutes. **Have ready** your product page's address, and one customer or figure you can cite.

1. On Home, choose **Describe an offer**.
2. Choose **Fill in with your agent** and paste the prompt into your agent, or fill the fields yourself: a name, a one-liner, benefits, proof points and what replies may say about price.
3. Under **What you want from people**, keep **Sell**, or pick another goal, such as a partnership or a mention. **Change the goals, or make your own** opens the list, where you can add one for anything else, such as podcast guests. For a goal that does not sell, also say what you ask them to do and what they get in return. Make a separate offer, and a persona for it, for each goal.
4. Under **What you don't offer**, list what no email should promise. Replies can then say no instead of "I will find out".
5. Check every line is true, then **Save offer**.

![Describe an offer](../screenshots/offers/new-1280-light.png)

**Ask your agent:** `In Zorli, draft an offer from my product page at https://brightside.example. Show it to me, and save it once I agree.`

## 6. Build a persona

**Why** Research scores each company against it and writes to the people it names. **Takes** about 10 minutes. **Have ready** the job titles you sell to, and what makes a company a fit or not.

1. On Home, choose **Build a persona**, then **Start from a template**, or **Fill in with your agent**.
2. Pick the offer it is for, and check each part: who you write to, the companies that fit, buying signals, reasons to skip, pains and keywords. Each part has a short *why*.
   Under **Site signals**, mark what a company's own website should or should not show, such as Google Ads tags or online booking: **Required** and **Ruled out** skip a company before it is scored, and **Boost** adds to its fit score. These rules only apply to companies whose pages research could read.
   The built-in signals do not suit every product, so you can choose **Add your own signal**: a name, and the words or addresses to look for on companies' pages. **Try it** shows which researched companies match, with the words found. Every persona in the workspace can then use it. A first email mentions it only if you tick **First emails may mention it**.
3. **Save persona**.

![Build a persona from a template](../screenshots/personas/template-picker-1280-light.png)

**Ask your agent:** `In Zorli, show me the persona templates, then start a persona for my offer from the one that fits best.`

## 7. Write a sequence

**Why** It decides what each contact receives and when, and when to stop. **Takes** about 10 minutes. **Have ready** nothing: start from a template and change the words.

1. On Home, choose **Write a sequence**, then **Start from a template**.
2. Edit each step's subject and email. **Add a fill-in** puts in a contact's details, a line written from the company's research, or your company's and mailbox's own details, so each person gets their own words.
3. Check the send window and the stop rules (a reply from anyone at a company stops everyone there), then **Save sequence**.

![Write a sequence from a template](../screenshots/sequences/template-picker-1280-light.png)

**Ask your agent:** `In Zorli, show me the sequence templates, then start a sequence from the one that fits my persona.`

## 8. Import companies

**Why** These are the companies research reads and writes to. **Takes** about 5 minutes. **Have ready** a CSV or a list of company domains, such as an export from your CRM.

1. On Home, choose **Import companies**.
2. Drop a CSV (a domain or work email column is enough), or paste a list of domains. No list yet? Choose **Companies**, then **Find companies**, and search by kind of business and place.
3. Check the preview, which shows what each column feeds and what will be skipped (duplicates, unsubscribed addresses and do-not-contact domains), then import.

![Import companies: the preview before anything is saved](../screenshots/companies/import-preview-1280-light.png)

**Ask your agent:** `In Zorli, preview this import, then import it: <paste a CSV or a list of company domains>`

## 9. Calibrate your persona, then research the rest

**Why** A small sample shows whether the persona picks the right companies before research runs on the rest; your marks suggest changes to it. **Takes** about 15 minutes, while research runs. **Have ready** nothing. Each company researched uses one research run from your plan.

1. On Home, choose **Calibrate**. It opens your persona at its calibration.
2. Choose **Research 10 sample companies**. When each is read, mark it **Fit** or **Not a fit**.
3. Apply the **Suggested changes** you agree with. They make a new version of the persona.
4. Under **Research the rest**, research every company still waiting. Zorli reads and saves their pages; your agent answers the persona's questions from them, so keep it running: `Use the Zorli do_tasks tool to work through my open tasks.` The ones that fit, with someone to write to and an angle backed by evidence, go to **Review**.

Once companies are researched, **Companies** filters by **Their site shows** and **Their site does not show** (for example: has a Google Ads tag, no online booking seen), and a company's page shows each signal with the code it was found in. A first email may mention online booking, live chat or a linked job board when it supports the problem you solve. Ad tags only help pick companies: a tag does not show that ads are running.

![Research the rest, on the persona's screen](../screenshots/persona-research/running-1280-light.png)

**Ask your agent:** `In Zorli, start calibration for my persona Agency finance lead, show me the 10 sample companies with what research found, and help me mark each a fit or not.`

## 10. Launch your first campaign

**Why** It ties your offer, persona, sequence and mailboxes together. Nothing sends until you launch it. **Takes** about 10 minutes. **Have ready** your postal address for the footer, which the law asks for, unless Company details has it already.

1. On Home, choose **Start a campaign**. The wizard asks, one question at a time: the offer, the persona, the sequence, the mailboxes that send it, and optionally which companies it may write to.
2. **Check it, then launch** lists every launch check. Fix any that fail; each says how.
3. Choose **Launch campaign**. Only you can: an agent can make the draft, never launch it.

![The new campaign wizard's last step: check it, then launch](../screenshots/campaign-wizard/review-1280-light.png)

**Ask your agent:** `In Zorli, create a draft campaign from my offer, persona and sequence, then give me the link where I review it and launch it.`

When every step is done, Home says **You're set up** and what happens from here.

From the first launch, Home opens with **Now**: replies to answer, first emails to review, what went out today against what your mailboxes may send, and the last 30 days' replies. **Where everyone is** below it counts people and companies at each stage; open one to see who they are and why, or open **People** for everyone. **Inbox** and **Review** in the navigation carry the same counts, and a campaign's own screen shows how it is doing.

**Schedule** shows everyone in a running sequence on a timeline, two weeks at a time: the emails that left and the days the next ones should go. Later times are the earliest an email may go, since the daily limits can move it.

## 11. Review first emails

**Takes** a few minutes a day.

Every first email waits for you in **Review**, best fit first, with the research behind each claim. **Approve and enrol** enrols the contact and sends it on the campaign's schedule (there is no undo, so check the email first). While other emails wait, choose **Approve and open next** to go straight to the next one, or **Approve and close**. **Edit draft** changes it first, and **Reject** skips the company with a reason. To reject several, tick them in the list. To approve many at once, look for **Approve … first emails together** above the list: you read a sample first. Once you trust a campaign's emails, **Settings → Automatic approval** can approve the strongest ones for you: it shows the checklist they must meet, and Review says why each other email still waits. It is off until you turn it on. An address marked **Mailbox not checked** is well formed and its domain accepts mail, but nobody checked that the person's mailbox exists.

![Review: a first email with its evidence](../screenshots/review/1280-light.png)

**Ask your agent:** `In Zorli, how many contacts wait in Review? Summarise the best three and give me the link.` The approval stays your click.

Your agent can also improve an email before you approve it: `In Zorli, make the first email to Arjun Mehta shorter and end it with a question.` Review then says an agent rewrote it, so read it before you approve.

**Add contacts later:** a running campaign takes new people at any time. On its **Contacts** tab, **Add a person** or **Import a CSV**, then press **Write first emails** for people at companies researched already, or **Research** for new companies. Each new person waits in Review; choose this campaign when you approve them. A company takes at most 3 people. Someone whose job title the persona does not look for is listed as not written: change their title, or add it to the persona.

Wrong name, address or time zone? Open the person's company and choose **Edit** beside them.

**Address needed** means the company's site names this person but shows no email for them. Add the address you were given with **Edit** on the company's page, then approve. If the site shows a shared inbox such as `info@`, the page offers it too.

## 12. Answer replies in the inbox

**Takes** a few minutes a day.

Replies land in the **Inbox**, sorted by what they need (**Needs reply**, **Needs a look**) and by intent (interested, a question, not now, out of office, a referral). Each reply that needs an answer comes with a drafted one: edit it if you like, then approve it to send. **Approve and open next** goes on to the next reply that waits for you.

![The inbox: a reply with its drafted answer](../screenshots/inbox/thread-1280-light.png)

**Ask your agent:** `In Zorli, which threads need a reply? Draft an answer to each and queue it for my approval.`

When someone asks you to stop, they are never emailed again, from any mailbox or campaign: by the unsubscribe button in their mail app, the link in your footer, or a reply that says so. If they ask you some other way, such as by phone, add them under **Do not contact → One person's email address**.

**Results** shows what is working: replies and bounces by persona, angle, the first email's subject line, step and mailbox. Subject lines and bounces are counted from the version that added them on; earlier emails are not in them.

## 13. Mark booked meetings

Connect the tool people book you in, and a booking stops the emails to that company by itself. Go to **Settings → Booked meetings** (Owners and Admins).

- **Cal.com**: name whose it is and choose **Get the address and secret**. In Cal.com, open **Settings → Developer → Webhooks**, choose **New**, paste both, leave Booking created, rescheduled and cancelled on, and save.
- **Calendly**: create a personal access token in Calendly with the scopes `users:read`, `scheduled_events:read` and `webhooks:write`, paste it and choose **Connect Calendly**.

Each person's own account is connected once. A booking counts when the person, or anyone at their company's domain, is someone you wrote to or imported. **Results** then counts the meetings each campaign led to.

## If you were invited

1. Accept the invitation from your email and sign in.
2. Home shows your one step: **Connect a mailbox** (step 3 above), if your role may connect one. Your workspace's owner and admins do the rest.
3. Then work in **Review** and the **Inbox** (steps 11 and 12). Sharing, shared mailboxes and approving each other's drafts are in [Working as a team](working-as-a-team.md). Connect your own agent from **Connect an agent** if you like: it acts as you, with your role's permissions.
