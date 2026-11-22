# BuildBase

coldmailer does not keep passwords or its own user accounts. Sign-in, workspaces, members, roles and (for a hosted service) billing come from BuildBase (decision D-012). Every self-hosted instance needs a BuildBase organisation of its own. Everything you copy from BuildBase is entered on the app's setup page and kept in the instance's settings or its encrypted vault, never in a Cloudflare variable.

In this guide `<api>` is your API's address, `https://<prefix>-api.<your subdomain>.workers.dev` (or `https://api.<your domain>` after [domains.md](domains.md)).

## 1. In the BuildBase console

1. Create an organisation (or use an existing one). Note its **organisation id**.
2. Create an **auth client** for the app. Note its **client id** and **client secret**.
3. Under **Settings, API keys**, create an **organisation API token** with the **admin** role, signed in as the organisation's owner. It has the form `<organisation id>:<secret>`; you paste the whole thing. The API swaps it for a BuildBase session (`POST /api/v1/public/token/exchange`) and does all its background work on that session, which BuildBase opens for the person who created the token. So what the token can reach is what that person can reach: the workspace list and each workspace (only those the person can open), its members (`workspace:members:view`), the permissions BuildBase resolves, and notifications (any member); in hosted mode also credits and plan limits (`workspace:usage:record`) and the subscription (`workspace:billing:view`). BuildBase answers these for the workspaces its creator belongs to (whether an owner's session also opens workspaces the owner is not a member of is not confirmed yet, CR-116). The API calls no `/api/v1/server` route, so the token needs no subscriber, email or content grants.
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

Before you press **Test and save**, add the redirect URL the step shows (with a Copy button) to the auth client's allowed redirect addresses (step 3.1 below): the test asks BuildBase for a sign-in with that address, and until it is registered the step stops with "BuildBase does not accept the redirect URL … yet", naming the address, and marks the redirect URL's copy field. The page checks every value with BuildBase, on the routes the instance itself uses, before it saves them, and names anything BuildBase refused: the ids open a sign-in request, the client secret goes through the sign-in code exchange with a code no sign-in issued (BuildBase checks the secret before the code, so nothing is spent), and the API token is swapped for a session.

## 3. Register the instance's addresses with BuildBase

1. **Sign-in return address.** The setup wizard's Connect BuildBase step shows it as the redirect URL, with a Copy button. Add it to the auth client's allowed redirect addresses.
2. **Webhook.** The wizard's Webhook step shows this URL with a Copy button. Add a webhook endpoint at `<api>/v1/webhooks/buildbase` for the workspace events (`workspace.created`, `workspace.deleted` and the `workspace.member_*` events). They create each workspace's data when it is made in BuildBase and keep members and roles current. Copy the endpoint's **signing secret**.

Then, back on the setup page: sign in from the same browser that entered the setup code to become the instance admin, and save the webhook signing secret. The API refuses any webhook whose signature does not match. Saving it also sets up the workspaces BuildBase already has, and the Webhook step shows when BuildBase's last workspace or member event was handled (**Check again** after you add someone to a workspace or create one).

If workspaces were created in BuildBase before the webhook worked, the instance admin can provision them from the API (`POST /v1/provisioning/backfill`).

## 4. AI agents over MCP (optional)

People can connect AI agents (Claude, ChatGPT, Cursor and other MCP clients) to their workspace through the MCP endpoint at `<api>/mcp`. Agent sign-in, consent, client registration and token refresh are BuildBase's; the API mints its own agent tokens. Agents sign in through their own auth client, separate from the web app's sign-in client of step 2. In the BuildBase console:

1. Add an auth client of type **OAuth 2.0 provider** (client kind **Agent**), titled for example `MCP`.
2. Set its **application token URL** to `<api>/v1/mcp/token` and turn **PKCE** on.
3. Optionally set its **application profile URL** to `<api>/v1/mcp/me` and its **application revoke URL** to `<api>/v1/mcp/revoke` (or leave them blank).
4. Copy its client ID and client secret (the secret is shown once).

Then, in the app, an instance admin opens **Settings → Deployment** (or the setup wizard's optional **AI agents** step, which saves the same client), pastes them into **Agent client ID** and **Agent client secret** under **AI agents (MCP): BuildBase agent client**, presses **Save agent client** and then **Test**: it passes when the endpoint answers its server card and its protected-resource metadata (`<api>/.well-known/oauth-protected-resource/mcp`) names it and BuildBase and an agent client is saved (**Not set up** without one). BuildBase signs its token and revoke requests with the agent client's secret, and the API checks them with it alone; until an agent client is saved, agents cannot sign in (the web sign-in client of step 2 is never used for MCP). Each person finds the URL and the steps on **Connect an agent** (`/settings/connect-agent`), also written up in [connect-an-agent.md](connect-an-agent.md).

An agent acts as the person who connected it, through the API's own routes: it sees only the mailboxes and threads that person sees, and may do only what their role allows. It can read the inbox, the mailboxes, the review queue and reply drafts and write reply drafts, and it can set up and run outreach: start connecting a Google or Microsoft mailbox (the person signs in on the provider's page), sending domains, offers, personas, sequences, companies, draft campaigns (create, change, pause, archive) and results. It never approves, undoes, discards or sends anything, launches or resumes a campaign, or receives a mailbox password: a person does those in the app, and the agent gets a link to the screen. The full tool list is in [connect-an-agent.md](connect-an-agent.md). In hosted mode, the write tools need the `mcp_writes` feature in the workspace's plan. Browser-based MCP clients cannot call the endpoint yet (it sends no CORS headers); desktop and server clients can.

## 5. Running it as a paid service (optional)

A self-hosted instance bills nothing. To charge customers through BuildBase's plans and credits, see "Hosted mode" in docs/configuration.md: you add the feature and limit slugs (`autopilot`, `mcp_writes`, `tracking`, `mailboxes`, `tracking_domains`) to your plans in the BuildBase console, and the instance admin switches the instance to hosted.

## When you move to your own domain

Update both addresses from step 3 (and the agent client's token, profile and revoke URLs from step 4) to the new API host: [domains.md](domains.md).
