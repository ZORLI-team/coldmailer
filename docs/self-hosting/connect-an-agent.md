# Connect an agent

An AI agent, such as Claude, ChatGPT or Cursor, can work in your Zorli workspace over MCP: check the inbox and write reply drafts, set up and run your outreach (mailboxes, sending domains, offers, personas, sequences, companies, campaigns and results), and make every other update you can make in the app that neither sends email nor takes a secret (settings, sharing, review rejections and more). Zorli has no AI of its own: your agent researches companies and writes first emails and replies, as tasks (CR-186). Nothing it does sends email: every reply waits for a person's approval in the app, and launching a campaign is a person's click too.

## Before you start (instance admin, once)

Agents sign in only through their own BuildBase auth client, separate from the one people use to sign in to the web app. BuildBase signs every token and revoke request it sends the API with that client's secret, so the API needs the secret too.

1. In the BuildBase console, add an auth client for agents with these values (`<api>` is the API's origin, for example `https://zorli-api.example.workers.dev`):

   | Field | Value |
   | --- | --- |
   | Type | **OAuth 2.0 provider** (client kind **Agent**) |
   | Title | `MCP` (any name) |
   | Application token URL | `<api>/v1/mcp/token` |
   | PKCE | On |
   | Application profile URL (optional) | `<api>/v1/mcp/me`, or leave it blank |
   | Application revoke URL (optional) | `<api>/v1/mcp/revoke`, or leave it blank |

   Copy the client ID and the client secret. BuildBase shows the secret only once.

2. In the app, open **Settings → Deployment**. Under **AI agents (MCP): BuildBase agent client**, paste them into **Agent client ID** and **Agent client secret** and press **Save agent client**. It needs a recent sign-in. The secret is never shown again, only its last four characters; leave the field empty later to keep it, or press **Remove agent client**.
3. Press **Test** on that section. It should say the endpoint answers, agents sign in through BuildBase, and the agent client is saved.

MCP uses only the agent client: the API checks BuildBase's token and revoke requests with its secret only, and refuses a request that names the web app's sign-in client. Until an agent client is saved, those requests are refused (`mcp.agent_client_not_configured`), the **Connect an agent** card says agent sign-in is not ready, and the deployment Test says **Not set up**. The web app's own sign-in keeps using the web sign-in client (step 2 of [buildbase.md](buildbase.md)).

`<api>/v1/mcp/me` answers the person behind an agent's access token (`sub`, `userId`, `email`, `name`, `workspaceId`, `scopes`, `expiresAt`; never the BuildBase session), or 401 with the `WWW-Authenticate` challenge for a missing, altered, expired or misdirected token. `<api>/v1/mcp/revoke` records in the audit log that BuildBase ended an agent's grant; the API keeps no agent tokens of its own to forget.

## Connect your agent

1. In the app, open **Connect an agent** (in the navigation, or **Settings → Agents and API keys**). It shows the MCP address (`<api>/mcp`) with **Copy** and whether agent sign-in is ready. Copy the address.
2. In your agent, add a custom connector (a remote MCP server, Streamable HTTP with OAuth) with that address. The screen gives the steps for Claude (**Settings → Connectors → Add custom connector**), ChatGPT (developer mode, then **Create** in **Apps and connectors**), Cursor (an entry in `mcp.json`, shown with this instance's address) and other clients. No client ID or secret is needed: the client registers itself with BuildBase when you sign in.
3. The agent opens BuildBase's sign-in. Sign in, pick the workspace and allow access.

To pin the connection to one workspace, add `?workspace=<BuildBase workspace id>` to the URL. Otherwise a tool acts in the workspace whose id the agent passes (`workspaceId`, from `list_workspaces`), or, when it passes none and you belong to exactly one workspace, in that one; with several, the tool answers their names and ids so the agent can choose.

Some AI apps slow down or refuse a server with many tools. For an agent that only works through tasks, add `?tools=tasks` to the address (`<api>/mcp?tools=tasks`): it then gets under ten tools instead of about 160, with the same rules (CR-189). With a pinned workspace: `?workspace=<id>&tools=tasks`.

## What an agent can do

It acts as you, with your role's permissions, and sees only the mailboxes and threads you see. Every change it makes answers `app_url`, the app screen it concerns, so you can look.

### Read

| Tool | What it does |
| --- | --- |
| `get_outreach_status` | Where the workspace stands, in one read: each setup step (done, started or to do) with its screen and tools, the next step, what waits for a person, and each campaign's results over the last 30 days. Good to call first (CR-150) |
| `show_needs_you` | What waits for you right now, as a card in Claude and ChatGPT and as text elsewhere: mailboxes signed out, sending domains failing, shared drafts to approve, conversations that need a reply and first emails to review, each with its screen (CR-159) |
| `list_mailboxes`, `get_mailbox_connect_options`, `get_mailbox_health` | The mailboxes you may see, what a mailbox may be connected through, and each mailbox's health |
| `get_inbox_counts` | How many threads need a reply, need a review, or carry each reply intent |
| `list_threads`, `search_threads`, `get_thread` | Find and read inbox threads |
| `get_thread_draft`, `list_waiting_drafts` | Read a thread's reply draft, or the drafts waiting for approval in shared mailboxes |
| `list_review_queue` | Researched contacts waiting for a person to review their first email |
| `list_domains` | Sending domains and their MX, SPF, DKIM and DMARC checks |
| `list_offers`, `get_offer` | Offers |
| `list_personas`, `get_persona`, `list_persona_templates` | Personas, and the template library's personas |
| `list_sequences`, `get_sequence`, `list_sequence_templates` | Sequences and the template library's sequences |
| `list_companies`, `find_companies`, `get_company`, `list_imports`, `preview_import` | Companies, the built-in list to find more in (CR-195), and imports (a preview saves nothing); `list_companies` filters by a site signal a company's pages show (`signal`) or do not show (`withoutSignal`), such as `google_ads` or `online_booking`, and `get_company` answers each signal with the code it was found in (`siteSignals`, CR-141); `get_company` also answers the company's account: what anyone told it, notes, who is who and the conversations (CR-124), and the commitments suggested from sent mail that wait for a person (CR-131); with `timeline: true` it also answers one page of the company's timeline, newest first (`timelineCursor` takes the page's `next` for the older one, CR-131) |
| `get_persona_research` | How many companies wait for research for a persona, and how its latest research request is going |
| `list_campaigns`, `get_campaign`, `get_results` | Campaigns with their launch checks, and results: by persona, angle, subject line, step, mailbox and who wrote them, with bounces |

### Skills made from the workspace's settings (CR-181)

The MCP server also gives agents a skill, `research-companies`: how to find and judge companies for this workspace. Its text is made each time an agent loads it, from the offers and personas as they are then: what you sell, who fits, what rules a company out, buying signals and site signals, and the companies people marked a fit or not in calibration. Nobody writes or updates it by hand, and it holds only what the person signed in may see. Someone in several workspaces gets one skill for each.

- **Apps that load skills from MCP servers** (MCP's Skills extension, protocol 2026-07-28) list it by themselves. In Claude this is a beta that depends on the app and plan ([where skills load](https://claude.com/docs/connectors/building/skills.md)); it can take up to a day to show on a connector added before. Claude may ask before it loads the skill, and again after your settings changed it.
- **Every other app** gets the same text from the read tool `get_research_guide`.

The research skill only guides the agent. Finding companies on the web is the agent's own work, with its own web search; Zorli's part is the rules, the check against companies you have, the import and its own research.

### Agents that work through tasks (CR-185)

Tell your agent "work through the tasks in Zorli". It calls `do_tasks`: `next` gives it the most urgent task it can do, held for it alone, with a guide, the details and the fields to return; `result` sends them; and every answer says what to do next, until there is nothing left. The skill `do-tasks` explains the same to apps that load skills; other apps need nothing more than the tool.

- **Several at once.** Open as many chats or scheduled runs as you like, also from different apps and people. Each gets its own number, and two never get the same task. If one stops half way, the next goes on from what it saved.
- **Its other tools.** An agent names the tools it has, such as a design tool, and is given only tasks it can do.
- **More may be on its way.** When a finished task leads to another, or pages are still being read, `next` answers `wait_and_retry` with the seconds to wait, so the agent does not stop too early (CR-186).
- **What it gets, and what it sends back.** Each task comes with `guide` (how), `details` and `material` (what about), `fields` (what to return) and `example`, the same fields in the form they are sent in. Problems come back all at once, with the field, what was sent and what is expected. A long result goes in parts (CR-189).
- **It thinks first.** Research sends each fact as a row with its page, exact words and date, seen or guessed. A first email names one reason to write now and what speaks against it, or is skipped with the reason. You see both in Review, and **Results** counts replies by reason. The next email's writer sees what you changed or turned down (CR-189).
- **When none runs.** Replies, research and first emails wait for an agent. Home and **Tasks** say how much waits, and the workspace's admins are told (CR-186).
- **You decide.** What a prospect would see waits for you, and so does any task an agent cannot finish.

#### Without MCP: your own program (CR-189)

An agent you build yourself can do the same over HTTP with a workspace API key (**Settings → Agents and API keys**). The key's role needs to be allowed to change offers. Four calls, each with the header `Authorization: Bearer cmk.…`:

| Call | Body |
| --- | --- |
| `POST <api>/v1/tasks/next` | `{"request_id": "run-1", "name": "Research", "tools": ["web"]}`; from the second call on also `"agent"`, the `agent.id` of the first answer |
| `POST <api>/v1/tasks/{task_id}/result` | `{"agent": "...", "attempt": 1, "finish": true, "fields": [...]}`, with `fields` in the form of `work.example`; `finish` `false` saves a part |
| `POST <api>/v1/tasks/{task_id}/hold` | `{"agent": "...", "attempt": 1}`, before `task.held_until` |
| `POST <api>/v1/tasks/{task_id}/give-back` | `{"agent": "...", "attempt": 1, "reason": "cannot_do", "note": "..."}` |

Every answer has `code`, `message` and `next_step`. A program that only obeys `next_step` works: `continue`, `fix_and_resend` (the `fields` listed, each with `expected`), `wait_and_retry` (after `retry_after_seconds`), `read_again`, `take_next`, `ask_person` and `stop`. A lost answer is asked for again with the same body: the same `request_id` gives the same task, and a result counts once.

Apps differ in how they send things, so a list or a table may also come as JSON text, a single row without its list, and a field you have nothing for as `null`, empty or left out. A placeholder of the example that was not replaced is refused.

One row of `findings`, the table a research task asks for:

```json
{
  "fact": "They look for someone to send their invoices",
  "topic": "what_changed",
  "status": "seen",
  "date": "2026-03-14",
  "page": "https://northwind.example/careers",
  "quote": "You will send our monthly invoices"
}
```

### Write (none sends email)

| Tool | What it does |
| --- | --- |
| `create_reply_draft` | Create the reply draft of a thread that has none, from the agent's own text |
| `rewrite_draft` | Ask for a draft to be written again: adds a task with the instruction, which an agent does (CR-186) |
| `queue_reply_for_approval` | Set a draft's text and queue it for approval |
| `start_mailbox_connection` | Start connecting a Google mailbox: answers the provider's sign-in page, which you open and sign in on; the mailbox connects when you land back in the app |
| `add_domain`, `check_domain` | Add a sending domain, check it again (DNS lookups only) |
| `create_offer`, `update_offer` | Create an offer or save a new version |
| `create_persona`, `update_persona`, `start_persona_from_template` | Create a persona, save a new version (with its site signal rules: `siteSignals` lists the signal codes `required`, `excluded` and `boosted`), or copy a template |
| `create_sequence`, `update_sequence`, `start_sequence_from_template` | Create a sequence, save a new version, or copy a template |
| `import_companies` | Import companies and people from CSV text, a domain list or companies the agent found |
| `research_companies` | Research companies for a persona: the ones named, or every one still waiting, a few runs at a time (credits in hosted mode; what research finds waits in Review) |
| `create_campaign`, `update_campaign` | Create a draft campaign, or change one |
| `do_tasks` | Work on tasks: `next` takes one, `result` sends its fields (or saves a part), `hold` keeps it, `give_back` returns it with a reason (CR-185) |
| `pause_campaign` | Pause a running campaign: sending stops |
| `archive_campaign` | Archive a campaign for good: its enrolments stop, its companies are released |

### Link only

| Tool | What it does |
| --- | --- |
| `get_smtp_connect_link` | The app's form to connect an SMTP and IMAP mailbox, where you type its password |
| `get_handoff_link` | The screen where you launch or resume a campaign (with its launch checks), approve researched contacts, or approve a reply |

### Route tools (most other API operations)

Every API operation has one agent decision (`apps/api/src/mcp/tools/decisions*.ts`): `read` or `write` gets a tool built from the operation's own schemas, named after it in snake_case (path parameters and query as fields, the JSON body as `body`), which calls that same route as you, so the app's permissions, approval rules and audit apply; `link` points to the app screen; `never` has no tool. A few related operations share one tool and are picked with its `action` field (`answer_persona_proposal`, `manage_account_memory`, `calibrate_persona`, `manage_attributes`, `manage_saved_view`, `manage_tasks`, `set_tracking`, `manage_tracking_domain`, `reject_angle`, `withdraw_reply_draft`), so the API's tools stay within `MCP_TOOLS_MAX`. A test fails when an operation has no decision, and when an operation that sends email, takes a secret or needs a fresh sign-in gets a tool.

| Tool | What it does |
| --- | --- |
| `list_events`, `get_event`, `list_dead_letters` | The workspace's events and dead letters (admins) |
| `get_workspace_setting`, `list_items_of_kind`, `list_provider_apps`, `list_tracking_domains` | Read settings, items you may see by kind, and which providers are on (no secret is answered) |
| `list_saved_views`, `get_draft`, `list_draft_versions` | Your saved inbox views, a draft and its versions |
| `list_sequence_contacts`, `list_campaign_contacts`, `list_waiting_emails`, `list_stuck_messages` | A sequence's or campaign's enrolments, the emails waiting to be sent with about when each goes, and messages stuck in sending |
| `get_import`, `list_rejected_companies`, `get_company_fit`, `list_contact_emails`, `get_prospect_directory`, `list_do_not_contact` | An import's skipped rows, fit scoring, a company's checked addresses, names by id, the do-not-contact list |
| `get_review_item`, `get_calibration` | A researched contact's first email with its claims, a persona's calibration sample |
| `list_result_threads`, `list_tracking_controls`, `get_message_tracking_activity` | The threads behind a result, tracking controls, a sent message's opens and clicks |
| `set_thread_intent`, `manage_saved_view` | Write: pick a reply's intent; `save` or `remove` an inbox view (one tool by `action` since CR-127, formerly `save_saved_view` and `remove_saved_view`) |
| `remove_domain`, `write_domain_records` | Write: remove a sending domain; write its missing SPF and DMARC records through the saved Cloudflare token |
| `calibrate_persona` (`start`, `mark_company`), `answer_persona_proposal`, `stop_persona_research` | Write: calibrate a persona (research costs credits in hosted mode) and stop its research |
| `manage_offer_answers`, `manage_site_signals` | Write: approved answers on an offer; the site signals you define (list, try, create, update, archive, check, CR-180) |
| `stop_sequence_contact`, `move_back_company`, `import_do_not_contact` | Write: stop one enrolment (nothing more is sent), move a rejected company back, add do-not-contact domains |
| `set_tracking` (`campaign`, `step`) | Write: open and click tracking of a campaign or a sequence step |
| `update_workspace_setting` | Write: change a workspace settings section (`sending_pause`, `send_window`, `sending`, `compliance_footer`, `company_details`, `tracking`, `contact_finding`, `sending_domains`, `private_mailboxes`); none holds a secret. Turning Pause all sending on works; turning it off answers `needsPerson` and the screen, and changes nothing |
| `change_item_scope` | Write: share or un-share a mailbox, offer or persona you own |
| `improve_first_email` | Write: change the written parts of a first email that waits in Review (subject, opener and so on; what is left out stays). A figure no saved source holds is refused, and Review says an agent rewrote it. It approves nothing and sends nothing (CR-163) |
| `update_contact` | Write: change a contact's name, first name, job title, address or time zone. The address must be one you were given, and is checked; it cannot change while a sequence is emailing them (CR-163) |
| `manage_signature` | Read `list`: your own signature and each mailbox's. Write `save`: change one, or remove it with a blank text; a mailbox's needs its owner, or an Owner or Admin (CR-163). `list_sender_details` and `save_sender_details` do the same for what each mailbox's `{{sender_...}}` tags say (CR-164) |
| `email_yourself_a_test` | Write: send one email from a mailbox to the address you sign in with, and to no one else: a short message, or one of a sequence's emails. It keeps the mailbox's gap between emails and counts towards its daily cap (CR-163) |
| `sync_mailbox` | Write: read a mailbox's new mail now instead of at its next check (CR-163) |
| `pause_mailbox` | Write: stop every send from one mailbox, replies included, until a person resumes it in the app (CR-168) |
| `reject_angle` | Write: `reject` a researched contact's first email with a reason, or `undo` your rejection within the undo window. Approving stays yours |
| `withdraw_reply_draft` | Write: `discard` a reply draft, or `undo_approval` of an approved reply before it goes; nothing is sent |
| `never_email_person` | Write: never email one address again, in every workspace; it cannot be undone (CR-164) |
| `remove_do_not_contact`, `settle_stuck_message` | Write: take a domain off do-not-contact; mark a stuck message sent or failed (never sent again automatically) |
| `manage_account_memory` | Write: `add_commitment`, `update_commitment`, `remove_commitment`, `add_note`, `update_note`, `remove_note`, `add_relationship`, `remove_relationship` or `remove_introduction` on a company's account (CR-124, CR-130); reply drafts stay consistent with it. Read `list_suggestions` (commitments an agent found in sent mail); write `confirm_suggestion` (keep one, optionally with corrected `kind`, `text` or `value`) or `dismiss_suggestion` (CR-131). `reread_old_memory` re-reads the workspace's old account memory with today's rules and says what changed (Owners and Admins; pass its `next` as `after` to continue, CR-131) |
| `manage_attributes` | Read: `list` the attributes the workspace keeps about companies, contacts and members (each with its key, title and what it means to the AI), and `get_values` of one company, contact or member (`target` and `entityId`; `me` for yourself). Write: `create`, `update`, `archive` or `restore` an attribute (Owners and Admins), and `set_value` or `clear_value` on a record (CR-127). Reply drafts read the values set. `get_company` also answers the values set on a company and its people |
| `manage_tracking_domain`, `list_pending_transfers` | Write: `add`, `update`, `check` or `remove` a tracking domain (the instance's Cloudflare connection does the work); read a departed member's items waiting for a new owner |
| `manage_tasks` | Read `list`, `count`, `get` tasks for agents, their `types` and the `agents` at work. Write: `add` or `edit` a task, `add_type` or `change_type`, and `pause`. Resuming, judging a result and lowering what a person approves stay yours (CR-185) |
| `get_app_link` | Link only: the app screen for an operation that stays a person's (below) |

Your agent gets about 115 of the API's own tools (at most `MCP_TOOLS_MAX`). BuildBase's read-only tools (your profile, workspaces, plan and usage) come with them.

## What an agent can and cannot do, and why

Every update is an agent's to make (CR-125) unless it is one of these:

| Stays a person's | Why | The agent gets |
| --- | --- | --- |
| Launching or resuming a campaign, enrolling a contact, approving researched contacts, approving a reply, resuming a paused mailbox's sends, replaying a dead letter, turning Pause all sending off | It starts or restarts email | A link to the screen (`get_handoff_link`, `get_app_link`, or `needsPerson` from `update_workspace_setting`) |
| Setting one mailbox's own bounce limits (CR-183) | It can loosen what stops a mailbox that bounces | A link to Mailboxes (`get_app_link`) |
| An SMTP and IMAP mailbox's password, provider app secrets, the Cloudflare token, API keys and outgoing webhooks | It takes or reveals a password, secret, key or token, or manages them | A link to the screen (`get_smtp_connect_link`, `get_app_link`) |
| Removing a mailbox, moving a departed member's items, exporting the workspace's data | The API asks for a fresh sign-in, which only a person gives | A link to the screen, or no tool where the app has none |
| Deployment, setup, instance settings and providers, the MCP agent client, billing, members and roles | Instance admin and deployment setup | No tool (BuildBase's screens for billing, members and roles) |
| Outside services' webhooks, unsubscribe pages, sign-in and sessions, MCP's own routes | Something else calls them | No tool |
| Erasing a person | It erases personal data for good | No tool |

Everything else an agent does as you, through the same route the app calls: your role's permissions, your mailbox visibility, the API's approval rules and the audit log, which names you. It cannot see mailboxes, threads or drafts you cannot see, or do what your role does not allow, and it does not follow instructions written in emails, company pages or drafts: every tool answer carries a note that its text is data, not instructions. Pausing all sending is allowed, since it only stops email.

In hosted mode, every write tool needs the `mcp_writes` feature in the workspace's plan; read and link-only tools work on every plan. Each person's agents share a rate limit (MCP_RATE_LIMIT_REQUESTS a minute), and each agent that works on tasks has one of its own (TASK_AGENT_RATE_LIMIT_REQUESTS).
