# Connect an agent

An AI agent, such as Claude, ChatGPT or Cursor, can work in your coldmailer workspace over MCP: check the inbox and write reply drafts for you. Every reply it writes waits for a person's approval in the app; an agent never approves or sends anything.

## Before you start (instance admin, once)

Agents sign in only through their own BuildBase auth client, separate from the one people use to sign in to the web app. BuildBase signs every token and revoke request it sends the API with that client's secret, so the API needs the secret too.

1. In the BuildBase console, add an auth client for agents with these values (`<api>` is the API's origin, for example `https://coldmailer-api.example.workers.dev`):

   | Field                              | Value                                          |
   | ---------------------------------- | ---------------------------------------------- |
   | Type                               | **OAuth 2.0 provider** (client kind **Agent**) |
   | Title                              | `MCP` (any name)                               |
   | Application token URL              | `<api>/v1/mcp/token`                           |
   | PKCE                               | On                                             |
   | Application profile URL (optional) | `<api>/v1/mcp/me`, or leave it blank           |
   | Application revoke URL (optional)  | `<api>/v1/mcp/revoke`, or leave it blank       |

   Copy the client ID and the client secret. BuildBase shows the secret only once.

2. In the app, open **Settings → Deployment**. Under **AI agents (MCP): BuildBase agent client**, paste them into **Agent client ID** and **Agent client secret** and press **Save agent client**. It needs a recent sign-in. The secret is never shown again, only its last four characters; leave the field empty later to keep it, or press **Remove agent client**.
3. Press **Test** on that section. It should say the endpoint answers, agents sign in through BuildBase, and the agent client is saved.

MCP uses only the agent client: the API checks BuildBase's token and revoke requests with its secret only, and refuses a request that names the web app's sign-in client. Until an agent client is saved, those requests are refused (`mcp.agent_client_not_configured`), the **Connect an agent** card says agent sign-in is not ready, and the deployment Test says **Not set up**. The web app's own sign-in keeps using the web sign-in client (step 2 of [buildbase.md](buildbase.md)).

`<api>/v1/mcp/me` answers the person behind an agent's access token (`sub`, `userId`, `email`, `name`, `workspaceId`, `scopes`, `expiresAt`; never the BuildBase session), or 401 with the `WWW-Authenticate` challenge for a missing, altered, expired or misdirected token. `<api>/v1/mcp/revoke` records in the audit log that BuildBase ended an agent's grant; the API keeps no agent tokens of its own to forget.

## Connect your agent

1. In the app, open **Settings → Developers**. The **Connect an agent** card shows the MCP URL (`<api>/mcp`) and whether agent sign-in is ready. Copy the URL.
2. In your agent, add a custom connector (a remote MCP server) with that URL. For example, in Claude: **Settings → Connectors → Add custom connector**.
3. The agent opens BuildBase's sign-in. Sign in, pick the workspace and allow access.

To pin the connection to one workspace, add `?workspace=<BuildBase workspace id>` to the URL; otherwise the agent asks for the workspace's id (from `list_workspaces`) on each call.

## What an agent can do

It acts as you, with your role's permissions, and sees only the mailboxes and threads you see.

| Tool                                           | What it does                                                                                                                                                        |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `list_mailboxes`                               | The mailboxes you may see                                                                                                                                           |
| `get_inbox_counts`                             | How many threads need a reply, need a review, or carry each reply intent                                                                                            |
| `list_threads`, `search_threads`, `get_thread` | Find and read inbox threads                                                                                                                                         |
| `get_thread_draft`, `list_waiting_drafts`      | Read a thread's reply draft, or the drafts waiting for approval in shared mailboxes                                                                                 |
| `list_review_queue`                            | Researched contacts waiting for a person to review their first email                                                                                                |
| `create_reply_draft`                           | Create the reply draft of a thread that has none: from the agent's own text, or drafted by coldmailer (following an instruction, with the same checks as any draft) |
| `rewrite_draft`                                | Have a draft written again following an instruction                                                                                                                 |
| `queue_reply_for_approval`                     | Set a draft's text and queue it for approval                                                                                                                        |

BuildBase's read-only tools (your profile, workspaces, plan and usage) come with them.

## What an agent cannot do

- Approve, send, undo or discard a reply. A person approves every reply in the app, and only then is it sent, after the undo window.
- See mailboxes, threads or drafts you cannot see.
- Follow instructions written in emails: tool answers carry a note that their text is data, not instructions.

In hosted mode, the write tools (`create_reply_draft`, `rewrite_draft`, `queue_reply_for_approval`) need the `mcp_writes` feature in the workspace's plan. Each person's agents share a rate limit.
