# Connect an agent

An AI agent, such as Claude, ChatGPT or Cursor, can work in your coldmailer workspace over MCP: check the inbox and write reply drafts, and set up and run your outreach (mailboxes, sending domains, offers, personas, sequences, companies, campaigns and results). Nothing it does sends email: every reply waits for a person's approval in the app, and launching a campaign is a person's click too.

## Before you start (instance admin, once)

Agents sign in only through their own BuildBase auth client, separate from the one people use to sign in to the web app. BuildBase signs every token and revoke request it sends the API with that client's secret, so the API needs the secret too.

1. In the BuildBase console, add an auth client for agents with these values (`<api>` is the API's origin, for example `https://coldmailer-api.example.workers.dev`):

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

## What an agent can do

It acts as you, with your role's permissions, and sees only the mailboxes and threads you see. Every change it makes answers `app_url`, the app screen it concerns, so you can look.

### Read

| Tool | What it does |
| --- | --- |
| `list_mailboxes`, `get_mailbox_connect_options`, `get_mailbox_health` | The mailboxes you may see, what a mailbox may be connected through, and each mailbox's health |
| `get_inbox_counts` | How many threads need a reply, need a review, or carry each reply intent |
| `list_threads`, `search_threads`, `get_thread` | Find and read inbox threads |
| `get_thread_draft`, `list_waiting_drafts` | Read a thread's reply draft, or the drafts waiting for approval in shared mailboxes |
| `list_review_queue` | Researched contacts waiting for a person to review their first email |
| `list_domains` | Sending domains and their MX, SPF, DKIM and DMARC checks |
| `list_offers`, `get_offer` | Offers |
| `list_personas`, `get_persona`, `get_persona_builder`, `list_persona_templates` | Personas, the persona builder's conversation, and the template library's personas |
| `list_sequences`, `get_sequence`, `list_sequence_templates` | Sequences and the template library's sequences |
| `list_companies`, `get_company`, `list_imports`, `preview_import`, `list_discovery_providers` | Companies, imports (a preview saves nothing) and discovery providers |
| `get_persona_research` | How many companies wait for research for a persona, and how its latest research request is going |
| `list_campaigns`, `get_campaign`, `get_results` | Campaigns with their launch checks, and results |

### Write (none sends email)

| Tool | What it does |
| --- | --- |
| `create_reply_draft` | Create the reply draft of a thread that has none: from the agent's own text, or drafted by coldmailer (following an instruction, with the same checks as any draft) |
| `rewrite_draft` | Have a draft written again following an instruction |
| `queue_reply_for_approval` | Set a draft's text and queue it for approval |
| `start_mailbox_connection` | Start connecting a Google or Microsoft mailbox: answers the provider's sign-in page, which you open and sign in on; the mailbox connects when you land back in the app |
| `add_domain`, `check_domain` | Add a sending domain, check it again (DNS lookups only) |
| `create_offer`, `update_offer` | Create an offer or save a new version |
| `draft_offer_from_url` | Draft an offer from a product page (runs a model: credits in hosted mode; saves nothing) |
| `create_persona`, `update_persona`, `start_persona_from_template` | Create a persona, save a new version, or copy a template |
| `message_persona_builder` | Talk to the persona builder (runs a model: credits in hosted mode; saves nothing) |
| `create_sequence`, `update_sequence`, `start_sequence_from_template` | Create a sequence, save a new version, or copy a template |
| `import_companies` | Import companies and people from CSV text or a domain list |
| `search_discovery` | Ask a discovery provider for companies (spends the provider's credits on the workspace's own key; saves nothing) |
| `research_companies` | Research companies for a persona: the ones named, or every one still waiting, a few runs at a time (credits in hosted mode; what research finds waits in Review) |
| `create_campaign`, `update_campaign` | Create a draft campaign, or change one |
| `pause_campaign` | Pause a running campaign: sending stops |
| `archive_campaign` | Archive a campaign for good: its enrolments stop, its companies are released |

### Link only

| Tool | What it does |
| --- | --- |
| `get_smtp_connect_link` | The app's form to connect an SMTP and IMAP mailbox, where you type its password |
| `get_handoff_link` | The screen where you launch or resume a campaign (with its launch checks), approve researched contacts, or approve a reply |

BuildBase's read-only tools (your profile, workspaces, plan and usage) come with them.

## What needs a person

- Anything that starts email: launching or resuming a campaign, approving researched contacts and their first emails into a campaign, and approving a reply (then sent after the undo window). The agent gets a link to the screen (`get_handoff_link`).
- Connecting a mailbox: you sign in on Google's or Microsoft's page, or type an SMTP and IMAP mailbox's password in the app. An agent never receives a mailbox password.
- Admin and instance settings, only in the app: deployment and setup, BuildBase's details, the MCP agent client, provider apps and their secrets, API keys, webhook endpoints, tracking domains and their Cloudflare connection, the Cloudflare token that writes DNS records, discovery, finder and verifier keys, billing, data export and deleting a person, and members and roles (BuildBase's own screens).

## What an agent cannot do

- Approve, send, undo or discard a reply, launch or resume a campaign, or enrol a contact.
- See mailboxes, threads or drafts you cannot see, or do what your role does not allow.
- Follow instructions written in emails, company pages or drafts: tool answers carry a note that their text is data, not instructions.

In hosted mode, every write tool needs the `mcp_writes` feature in the workspace's plan; read and link-only tools work on every plan. Each person's agents share a rate limit.
