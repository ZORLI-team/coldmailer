# Domains

Two different kinds of domain matter to a self-hosted instance:

- **The instance's own addresses**: where people open the app and where the API answers. They start on workers.dev and can move to a domain of yours.
- **Sending domains**: the domains your mailboxes send cold email from. Each needs its DNS records right before it may send.

## Move the app and API to your own domain

workers.dev works for trying the product, but spam filters distrust its links, so move before you email real prospects. You need a domain whose DNS is on Cloudflare, in the same account as the Workers.

Pick two hosts on one registrable domain, named so that the app's first label has `app` where the API's has `api`:

| Worker         | Host              |
| -------------- | ----------------- |
| `<prefix>-app` | `app.example.com` |
| `<prefix>-api` | `api.example.com` |

The app can also be on the bare domain, `example.com`, with the API on `api.example.com`.

With that naming the app needs no configuration: it finds its API by swapping `app` for `api` in its own host (or adding `api.` to a bare domain), and the API answers any https app origin on its own registrable domain (`example.com` here), so sign-in cookies work across the two. (If your hosts are named differently, set the app's `API_BASE_URL` and, if needed, save the exact app origins on the setup page: docs/configuration.md.)

1. In the dashboard: **Workers & Pages** > `<prefix>-api` > **Settings** > **Domains & Routes** > **Add** > **Custom domain**, enter `api.example.com`. Cloudflare creates the DNS record and the certificate. Do the same for `<prefix>-app` with `app.example.com`.
2. Check the API: `https://api.example.com/health` answers.
3. Set the API Worker's `APP_ORIGINS` variable (**Settings** > **Variables and Secrets**) to the new app address and the old one: `https://app.example.com,https://<prefix>-app.<you>.workers.dev`. Setup saved the address you first signed in from as the only one allowed, so without this the API refuses the new app. Both addresses then work side by side, and nothing that is running stops ([what changes when](../DOMAINS.md#both-addresses-work-while-you-move)).
4. **BuildBase:** add the new sign-in return address (shown on the app's setup page, **Settings** > **Setup**, once you open the app on its new host) and change the webhook URL to `https://api.example.com/v1/webhooks/buildbase`. If you use agents over MCP, change the application token URL to `https://api.example.com/v1/mcp/token` ([buildbase.md](buildbase.md)).
5. **Google:** add `https://api.example.com/v1/mailboxes/oauth/callback` to each Google client's redirect URIs, and change any Gmail push subscription's URL to the new push endpoint ([google.md](google.md)).
6. Open `https://app.example.com`, sign in, and connect (or reconnect) one mailbox to check the round trip.
7. Connect your agents again with the new MCP address, `https://api.example.com/mcp` ([connect-an-agent.md](connect-an-agent.md)): the next step ends their access on the old one.
8. In one save, set the API Worker's `API_BASE_URL` variable to `https://api.example.com` and `APP_ORIGINS` to the new app address alone ([configuration.md](../configuration.md)), so sequences that are already running put the new address in their unsubscribe links too.
9. Once everything works on the new hosts, remove the old workers.dev redirect URIs from Google and BuildBase. Keep the API Worker's workers.dev address on: email already sent carries unsubscribe links on it, and they must keep working. Leave Cloudflare for SaaS connected for the same reason while any tracking domain has been used.

Mailboxes that are already connected keep working: their sign-ins do not depend on the redirect URI after they are made.

## Sending domains

Send cold email from domains kept apart from your main one (`trybrightside.co` rather than `brightside.com`), so the main domain's reputation is never at risk. Mailboxes on those domains are Google or any SMTP and IMAP host.

In the app, **Sending domains** > add the domain. Zorli checks its MX, SPF, DKIM and DMARC records when you add it, whenever you ask and every day; a domain sends only once all four pass, and its mailboxes pause if one starts failing.

- **MX and DKIM** come from your mail provider: follow Google Workspace's (or your host's) instructions for the domain (Google turns DKIM on in its admin console).
- **SPF and DMARC** are records you add in DNS. If the domain's DNS is on Cloudflare, save a Cloudflare API token with **Zone** > **DNS** > **Edit** for those zones on the Sending domains page, and Zorli writes any missing SPF and DMARC records for you. The DMARC record it suggests or writes sends the daily reports to the domain's first connected mailbox (`rua`). A DMARC record of your own without `rua` still passes, with a warning and the record to use instead.

Unsubscribe and tracking links use the instance's API address unless a workspace sets up a tracking domain: [tracking-domains.md](tracking-domains.md).
