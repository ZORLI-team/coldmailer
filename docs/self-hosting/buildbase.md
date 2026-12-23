# BuildBase

BuildBase handles sign-in, teams and roles for Zorli. Every instance needs a BuildBase organisation. You collect four values from BuildBase, paste them into Zorli's setup wizard, and then give BuildBase two addresses that the wizard shows you.

Keep two browser tabs open: the [BuildBase console](https://console.buildbase.app) and your Zorli setup wizard ([README.md](README.md), step 6).

The secrets you copy here go only into the setup wizard, which keeps them encrypted. Do not put them in a file, a chat or a Cloudflare variable.

## 1. Prepare BuildBase

Sign in to the console as the **owner** of the organisation. Create an organisation first if you have none.

**Create the app's sign-in client.** This gives you three of the four values.

1. Open **Users** > **Authentication** (under **Access**) > the **Settings** tab.
2. Press **Create auth client**. Give it a title, such as `Zorli`, keep the type **Your app's sign-in**, and press **Create**.
3. Copy the **organisation id**, the **client id** and the **client secret** now. The secret is shown only once.

**Choose how people sign in.** Without this, the sign-in page has nothing to offer.

1. On the **Methods** tab, press **Add auth method** and add at least one, such as Google or an emailed link. Methods that send email also need an account under **Messaging** > **Sender accounts**.
2. Back on the **Settings** tab, press **Edit** beside your client, tick the methods under **Methods**, and press **Update**.

**Create an API token.** This is the fourth value.

1. Open **Settings** > **API keys** (under **Organization**) and press **Create API key**.
2. Give it a name, choose the **admin** role, keep the key type it offers, and press **Create**.
3. Copy the whole key, in the form `<organisation id>:<secret>`. It is shown only once.

The owner must create this key, because Zorli can reach only the workspaces that the key's creator can open.

## 2. Connect Zorli to BuildBase

In the wizard's **Connect BuildBase** step:

1. Copy the **redirect URL** it shows. In BuildBase, press **Edit** beside your auth client, then **Add redirect URL**, paste it exactly and press **Update**. Do this first, or the test below fails.
2. Back in the wizard, enter the four values (the API key goes in **Organisation API token**). The **API address** is `https://api.console.buildbase.app`.
3. Press **Test and save**. If BuildBase refuses a value, the wizard names it.
4. Sign in from the same browser. You are now the instance admin.

## 3. Add the webhook

The webhook is how BuildBase tells Zorli about new workspaces and members.

1. In the wizard's **Webhook** step, copy the URL. It ends in `/v1/webhooks/buildbase`.
2. In BuildBase, open **Settings** > **Webhooks** (under **Configuration**) and press **Create webhook**. Give it a name, paste the URL and leave **Enabled** on.
3. Under **Events**, tick the five about workspaces and their members: `workspace.created`, `workspace.deleted`, `workspace.member_added`, `workspace.member_removed` and `workspace.member_role_changed`. Press **Create**.
4. Copy the **signing secret**, which is shown only once, into the wizard and save.

To check it, add someone to a workspace in BuildBase, then press **Check again** in the wizard. It shows when BuildBase's last event arrived.

### Give your team its permissions

The person who creates a workspace can do everything in it. Everyone else can do only what their role allows, so do this before you invite people:

1. In BuildBase, open **Users** > **Settings** (under **Workspaces**) and add each **workspace** key from the first table of [permissions.md](../permissions.md) with **Add permission**. Leave out the keys that start with `instance_`.
2. Grant the keys to BuildBase's built-in roles. **Admin** already has every key. Give **editor** the keys marked for Member on that page, and **viewer** the ones marked for Reviewer.

If a button in Zorli refuses someone, their role is usually missing a key.

## 4. Let people connect AI agents (optional)

Claude, ChatGPT, Cursor and other agents sign in through a second auth client of their own. [connect-an-agent.md](connect-an-agent.md) has the steps, what an agent can do and what it never does. In short:

1. In BuildBase, add an auth client of type **OAuth 2.0 provider** (client kind **Agent**) with **PKCE** on and the application token URL `<api>/v1/mcp/token`, where `<api>` is your API's address.
2. Paste its client ID and secret into the wizard's **AI agents** step, or later into **Settings** > **Deployment**.
3. Press **Test**.

In hosted mode, an agent's write tools need the `mcp_writes` feature in the workspace's plan. Agents that run inside a web page cannot connect yet; desktop and server ones can.

## 5. Running it as a paid service (optional)

A self-hosted instance bills nothing. To charge customers through BuildBase's plans and credits, see "Hosted mode" in docs/configuration.md: you add the feature and limit slugs (`mcp_writes`, `tracking`, `mailboxes`, `tracking_domains`) to your plans in the BuildBase console, and the instance admin switches the instance to hosted.

## Good to know

- **What the API token can reach.** The API swaps the token for a BuildBase session (`POST /api/v1/public/token/exchange`) opened for the person who created it, so it reaches what that person can reach: the workspaces they can open, those workspaces' members (`workspace:members:view`), permissions and notifications, and in hosted mode credits, plan limits (`workspace:usage:record`) and the subscription (`workspace:billing:view`). Whether an owner's session also opens workspaces they are not a member of is not confirmed yet (CR-116). The API calls no `/api/v1/server` route, so the token needs no subscriber, email or content grants.
- **What Test and save checks.** The ids open a sign-in request, the client secret goes through the sign-in code exchange with a code no sign-in issued, and the API token is swapped for a session. Nothing is saved if BuildBase refuses one of them.
- **Workspaces made before the webhook worked** are set up when you save the signing secret. The instance admin can also do it from the API (`POST /v1/provisioning/backfill`).

## When you move to your own domain

Add the new redirect URL the app shows to your auth client, and change the webhook URL from step 3 (and the agent client's token, profile and revoke URLs from step 4) to the new API address: [domains.md](domains.md).
