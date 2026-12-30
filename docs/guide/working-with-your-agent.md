# Working with your AI agent

An AI agent such as Claude, ChatGPT or Cursor can work in your Zorli workspace as you: set up mailboxes, domains, offers, personas, sequences, companies and draft campaigns, read the inbox and write reply drafts. It never emails a prospect, launches a campaign or approves anything; the only email it can send is a test to yourself. Those always stay your click in the app, and the agent gives you the link to the exact screen.

Connect it early, right after you sign in: then every step of [Getting started](getting-started.md) can be done from its prompt.

## Connect it (about 2 minutes)

1. In the app, open **Connect an agent** in the navigation. It shows **Your MCP address** with **Copy**, and whether agent sign-in is ready.
2. Copy the address and pick your agent on the same screen:
   - **Claude**: **Settings → Connectors → Add custom connector**, paste the address, name it, then **Connect** and sign in.
   - **ChatGPT**: turn on developer mode, then **Create** under **Apps and connectors**, and paste the address.
   - **Cursor**: add the entry the screen shows (with your address already in it) to `mcp.json`.
   - **Other** MCP clients: add a remote MCP server (Streamable HTTP with OAuth) with the address.
3. BuildBase's sign-in opens. Sign in, pick your workspace and allow access. The agent gets your permissions in that workspace, and no more.
4. Try it: ask *"How many threads need a reply?"*

![Connect an agent: the MCP address with Copy, and each client's steps](../screenshots/connect-agent/1280-light.png)

### If it says agent sign-in is not ready

Agents sign in through their own BuildBase auth client, which the instance admin adds once (about 10 minutes). If you are the instance admin, **Set up agent sign-in** on Home's agent card (or **Open deployment** on **Connect an agent**) opens **Settings → Deployment** at **AI agents (MCP)**: it lists the values to enter in the BuildBase console, takes the client ID and secret, and **Test** checks it worked. The full steps are in [Connect an agent](../self-hosting/connect-an-agent.md). Anyone else: ask your instance admin.

## A prompt for every step

On every screen that asks you to write something (an offer, a persona, a sequence, an import, a sending domain, a new campaign), **Fill in with your agent** opens the address to connect and the exact prompt for that screen, with a copy button. Your AI shows you what it wrote and saves it once you agree.

Home gives the exact prompt for the step you are on, with **Copy prompt**, and one that works through everything still missing:

> Help me get Zorli ready for my first campaign. Check what I already have (mailboxes, sending domains, offers, personas, sequences, companies and campaigns), then help me with what is missing, one step at a time. Leave launching to me: give me the link.

| Step | Prompt |
| --- | --- |
| Connect a mailbox | `In Zorli, start connecting my Google mailbox and give me the sign-in page to open.` |
| Add a sending domain | `In Zorli, add <your domain> as a sending domain, tell me which DNS records to set, and check it again once I have.` |
| Describe your offer | `In Zorli, draft an offer from my product page at <your website>. Show it to me, and save it once I agree.` |
| Ask for something other than a sale | `In Zorli, create an offer for finding partners. Ask me what we want them to do, what they get in return and what we do not offer, then show it to me before you save it.` |
| Build a persona | `In Zorli, show me the persona templates, then start a persona for my offer from the one that fits best.` |
| Write a sequence | `In Zorli, show me the sequence templates, then start a sequence from the one that fits my persona.` |
| Set your signature | `In Zorli, set my signature to: <your name, company and website>` |
| See an email first | `In Zorli, send me a test of the first email in my sequence.` |
| Import companies | `In Zorli, preview this import, then import it: <paste a CSV or a list of company domains>` |
| Find companies that fit | `Research 10 companies that fit my persona. Use Zorli for who fits, show me why each one does, and import the ones I pick.` |
| Check one company | `Is <company website> a fit for us? Use Zorli for who fits.` |
| Calibrate your persona | `In Zorli, start calibration for my persona, show me the 10 sample companies with what research found, and help me mark each a fit or not.` |
| Launch a campaign | `In Zorli, create a draft campaign from my offer, persona and sequence, then give me the link where I review it and launch it.` |
| Improve first emails | `In Zorli, read the first emails waiting in Review, improve the weakest three, and show me what you changed. I will approve them.` |
| Fix a contact | `In Zorli, <name> at <company> is in New York. Set their time zone.` |
| Compare subject lines | `In Zorli, which subject line gets the most replies, and does any bounce more than the others?` |
| Any time | `Where does my outreach workspace stand, and what should I do next?` |
| What waits for you | `In Zorli, show me what needs me.` |
| Every day | `In Zorli, which threads need a reply? Draft an answer to each and queue it for my approval.` |

## Keep it running

Research, first emails and replies wait until an agent asks for work. Let your AI app start one by itself, so you do not have to:

1. On **Connect an agent**, pick your app and go to **Keep it running**.
2. Let the app use the `do_tasks` tool without asking each time. Otherwise a run waits for you.
3. Add a scheduled task in the app, every hour if your plan allows it, and paste the prompt from that screen.
4. Run it once. **Last scheduled run** then shows the time, and Home marks the step as done.

- **Claude**: **Scheduled → New task → Set up manually**. It needs a paid plan and runs with your computer off.
- **ChatGPT**: **Scheduled** in the sidebar. Every hour needs a paid plan. ChatGPT may stop a run to ask before a tool changes something, so look at the first runs.
- **Your own program**: send `"scheduled": true` with its first call ([the four calls](../self-hosting/connect-an-agent.md#without-mcp-your-own-program-cr-189)).

Each run counts toward your plan with that app, also when nothing waits. With a run once a day, work waits until the next one, and Zorli says so meanwhile. A scheduled agent has the same limits as any other: what a prospect would see waits for you.

## Let your agent find people

Research names the people a company's own site shows. Many sites show nobody, or no address. If you use a tool that finds people, connect it to the same agent, next to Zorli. Hunter, for example, has [a connector for Claude](https://help.hunter.io/en/articles/15553243-how-to-connect-hunter-to-claude-with-mcp). The research tasks then ask the agent to look there when a site is not enough, and to say which tool it used.

- Zorli never talks to the tool. Lookups use your own account and credits there.
- Zorli cannot confirm what the tool said, so **Review** shows "Found by your agent with Hunter", and no email to that address goes out until you approve it or press **Confirm address**.

## Give your agents tasks

**Tasks**, in the navigation, is a list of work for your agents. Add a task with **Add a task**: pick a type, such as **Look something up**, give it a title and say what the agent needs to know. Then tell any connected agent:

> Work through the tasks in Zorli. Take one, do it as its steps say, hand in the result, then take the next. Stop when there are none left.

Several agents can work at once. Each task goes to one agent, and if that agent stops, another takes over with what was saved so far.

- **Needs you** holds the results to approve and the questions agents have. Open one to see each answer with the page it is from. **Approve** it, **Ask for changes** with a note the next agent reads, or do it yourself. The next one opens after each decision. Tick several to approve, hand out again or cancel them together; a result a prospect will see is approved one by one.
- **Agents** shows who works on what. **Pause all agents** stops new tasks at once; work already started can still be handed in.
- **Settings → Task types** holds the steps agents follow, what they bring back and who approves it. Change them as you learn what works, or add your own. Agents suggest changes from what you corrected, which wait in **Tasks** for your approval.

What a prospect would see always waits for a person, whatever the type says.

![A task to approve, with its source](../screenshots/tasks/task-1280-light.png)

## See what needs you, as a card

Ask *"In Zorli, show me what needs me"*. Claude and ChatGPT show a card with what waits for you: mailboxes signed out, sending domains failing their checks, shared drafts to approve, conversations that need a reply and first emails to review. Each row opens the screen in the app where you act on it, and **Refresh** reads it again. The card approves and sends nothing. An agent without cards, such as Claude Code, says the same in words.

![The What needs you card](../screenshots/agent-cards/needs-you-680-light.png)

If your agent was connected before this card existed and does not find it, refresh or reconnect the connector.

## Research that follows your settings

When you ask your agent to find or check companies, it first reads a research guide made from your workspace: everything you saved about your offers (with your approved answers and what you don't offer; a price only when you published it), your personas with who fits and what rules a company out, your buying signals, and the companies you marked in calibration. The guide is made fresh each time it is read, so change a persona and the next research follows it. You never write or update it. When an offer wants something other than a sale, such as a partnership or a mention, the guide and the agent's tasks say so, with what to look for.

The agent searches the web itself, so use an app with web search turned on. It shows you what it found with a link for each reason, and imports nothing until you agree. In a long chat, ask it to load the guide again after you change a setting.

## Reach out for anything, and see what came of it

A goal says what an offer wants from people. Zorli comes with five: sell, partnership, mention or link, collaboration and affiliate. Change them or add your own in **Settings → Goals**, or ask your agent:

> In Zorli, make a goal for being a guest on podcasts. It never sells. Look for shows about running an agency that take guests. A win is "Recording booked", and "The episode is out", which you can check on the show's page. Keep the address of the show. Then make an offer and a persona for it.

Everything follows the goal: what research looks for, how first emails and replies are worded, and what **Results** counts.

- **Record a win** on the company's page, or tell your agent: *"In Zorli, Priya at Copperleaf Digital agreed to be a partner."* **Results** counts it when one of your campaigns wrote to them first.
- **Let your agent check it.** When a goal says how, your agent gets a task to look, for example, whether the link is on the page. It looks again every few days until it is there, at most 6 times, and then once a month. A win counts as lost only when two looks in a row do not find it.
- **Facts to keep** are saved for each company or person, such as the exact article an author wrote, and later emails read them.
- **Starter personas** for partners, article authors, editors, creators and affiliates are under **Personas → Build a persona → Start from a template**. For authors, tick **Also people without a job title**.

## Tell it what to keep in mind: attributes

An attribute is one fact you keep about a company, a contact or someone on your team, with what it means to your agent. Reply drafts read the values you set, so you say a thing once instead of in every prompt. An Owner or Admin defines them in **Settings → Attributes**, or asks the agent:

> In Zorli, add a company attribute `price_quote_currency`, titled Quote currency, one of USD, GBP and EUR, meaning "Quote prices in this currency. Only mention it if they ask about price." Then set it to EUR for Copperleaf Digital.

Anyone can set their own, such as a calendar link:

> In Zorli, set my `calendar_link` attribute to <your booking page>.

The agent uses one tool, `manage_attributes`, and `get_company` shows what is set on a company and its people.

## What a company was told: account memory

Everything anyone in the workspace told a company (prices, discounts, terms, promises, next steps) is kept on its account, and reply drafts stay consistent with it. When your agent answers a reply, it also names promises in our earlier emails that the fixed rules missed, such as "the usual discount"; nothing is used until someone keeps it. Ask the agent to go through them:

> In Zorli, show me the commitments suggested for Copperleaf Digital from our sent mail. Keep the ones that are real promises, correcting the words if needed, and dismiss the rest.

> In Zorli, what happened with Copperleaf Digital this month? Read its timeline and tell me who said what to whom.

An Owner or Admin can re-read memory recorded before today's rules (**Settings → Attributes → Re-read old memory**), or ask:

> In Zorli, re-read our old account memory and tell me what changed.

The agent uses `manage_account_memory` (`list_suggestions`, `confirm_suggestion`, `dismiss_suggestion`, `reread_old_memory`) and `get_company` with `timeline`.

## What stays your click

- Approving and sending a reply, and approving a first email in Review.
- Launching or resuming a campaign.
- Typing an SMTP and IMAP mailbox's password.
- Every admin setting: deployment, provider apps, API keys, webhooks, tracking domains, billing, members and roles.

The agent sees only the mailboxes and threads you see and does only what your role allows. Tools that cost credits, such as research, say so first. The full list of tools is in [Connect an agent](../self-hosting/connect-an-agent.md#what-an-agent-can-do).
