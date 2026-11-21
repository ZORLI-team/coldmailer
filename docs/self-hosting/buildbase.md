# BuildBase

coldmailer does not keep passwords or its own user accounts. Sign-in, workspaces, members, roles and (for a hosted service) billing come from BuildBase (decision D-012). Every self-hosted instance needs a BuildBase organisation of its own. Everything you copy from BuildBase is entered on the app's setup page and kept in the instance's settings or its encrypted vault, never in a Cloudflare variable.

In this guide `<api>` is your API's address, `https://<prefix>-api.<your subdomain>.workers.dev` (or `https://api.<your domain>` after [domains.md](domains.md)).

## 1. In the BuildBase console

1. Create an organisation (or use an existing one). Note its **organisation id**.
2. Create an **auth client** for the app. Note its **client id** and **client secret**.
3. Create an **organisation API token** whose API role may read subscribers. It has the form `<organisation id>:<secret>`; you paste the whole thing.
4. Under the organisation's permissions, add the custom permission keys the API checks, and grant each to roles, as the table in docs/permissions.md ("Keys the API checks", workspace keys only) shows: for example `settings.update` and `data.export` to Owner and Admin, `resources.read` to every role. A key no role holds simply refuses that action; the workspace's creator holds every key.

Keep the console open: the setup page shows two addresses to register in step 3.

## 2. On the setup page

After the setup code ([README.md](README.md), step 6), the setup page asks for:

| Field | Value |
| --- | --- |
| Organisation id | From step 1.1 |
| Auth client id | From step 1.2 |
| Client secret | From step 1.2 (kept in the vault) |
| Organisation API token | From step 1.3 (kept in the vault) |
| API address | `https://api.console.buildbase.app` for BuildBase's hosted console |

The page checks the ids and the API token with BuildBase before it saves them and names anything BuildBase refused. The client secret is checked by the first sign-in.

## 3. Register the instance's addresses with BuildBase

1. **Sign-in return address.** The setup page shows it under BuildBase's details ("On the auth client, register this sign-in address"). Add it to the auth client's allowed redirect addresses.
2. **Webhook.** Add a webhook endpoint at `<api>/v1/webhooks/buildbase` for the workspace events (`workspace.created`, `workspace.deleted` and the `workspace.member_*` events). They create each workspace's data when it is made in BuildBase and keep members and roles current. Copy the endpoint's **signing secret**.

Then, back on the setup page: sign in from the same browser that entered the setup code to become the instance admin, and save the webhook signing secret. The API refuses any webhook whose signature does not match.

If workspaces were created in BuildBase before the webhook worked, the instance admin can provision them from the API (`POST /v1/provisioning/backfill`).

## 4. AI agents over MCP (optional)

People can connect AI agents (Claude, ChatGPT, Cursor and other MCP clients) to their workspace through the MCP endpoint at `<api>/mcp`. Agent sign-in, consent, client registration and token refresh are BuildBase's; the API mints its own agent tokens. In the BuildBase console:

1. In the auth client's settings, set the **application token URL** to `<api>/v1/mcp/token`.
2. Turn on **agent sign-in** for the auth client.

Then, in the app, an instance admin opens **Settings → Deployment** and presses **Test** on **AI agents (MCP)**: it passes when the endpoint answers its server card and its protected-resource metadata (`<api>/.well-known/oauth-protected-resource/mcp`) names it and BuildBase. Each person finds the URL and the steps on **Settings → Developers → Connect an agent**, also written up in [connect-an-agent.md](connect-an-agent.md).

An agent acts as the person who connected it, through the API's own routes: it sees only the mailboxes and threads that person sees, and may do only what their role allows. It can read the inbox, the mailboxes, the inbox's counts, the review queue and reply drafts, and it can write reply drafts (create one in a thread that has none, have one rewritten, or set its text). It never approves, undoes, discards or sends anything: every reply waits for a person's approval in the app. In hosted mode, the write tools need the `mcp_writes` feature in the workspace's plan. Browser-based MCP clients cannot call the endpoint yet (it sends no CORS headers); desktop and server clients can.

## 5. Running it as a paid service (optional)

A self-hosted instance bills nothing. To charge customers through BuildBase's plans and credits, see "Hosted mode" in docs/configuration.md: you add the feature and limit slugs (`autopilot`, `mcp_writes`, `tracking`, `mailboxes`, `tracking_domains`) to your plans in the BuildBase console, and the instance admin switches the instance to hosted.

## When you move to your own domain

Update both addresses from step 3 (and the application token URL from step 4) to the new API host: [domains.md](domains.md).
