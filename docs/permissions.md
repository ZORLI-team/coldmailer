# Permissions

Who may do what in coldmailer comes from BuildBase (F-012). A workspace's members and their roles live in BuildBase; every protected API route names one permission key, and the API asks BuildBase whether the signed-in person holds it in the workspace the request names (the `X-Workspace-Id` header, BuildBase's workspace id). The answer is cached for `SESSION_CACHE_SECONDS`, so a role change in BuildBase applies within that time.

A test (`apps/api/src/http/routes/webhooks/buildbase/permissions.test.ts`) reads the first table below and fails `pnpm verify` when a route checks a key that is not listed, or a listed key is checked by no route. A feature that adds a route with a new key adds a row here in the same change.

## Keys the API checks

Workspace keys are custom permissions defined in the BuildBase console and granted to roles. Instance keys (starting `instance_`) are never set in BuildBase: only an instance admin holds them (the first person to sign in after setup, F-009).

| Key | Kind | What it allows | Routes | Owner | Admin | Member | Reviewer |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `events.read` | workspace | Read the workspace's events and dead letters in the event explorer | `GET /v1/events`, `GET /v1/events/{id}`, `GET /v1/dead-letters` | Yes | Yes | No | No |
| `dead_letters.replay` | workspace | Send a dead letter again | `POST /v1/dead-letters/{id}/replay` | Yes | Yes | No | No |
| `settings.read` | workspace | Read the workspace's settings, list the provider apps it may use (its own, then the instance's), and see its sending domains and their DNS checks | `GET /v1/settings/{section}`, `GET /v1/provider-apps`, `GET /v1/domains` | Yes | Yes | Yes | Yes |
| `settings.update` | workspace | Change the workspace's settings; add, edit, disable or enable its own provider apps (provider apps need a recent sign-in); add, check, edit and remove sending domains, write their SPF and DMARC records through Cloudflare, and save or forget the Cloudflare token (the token needs a recent sign-in) | `PUT /v1/settings/{section}`, `POST /v1/provider-apps`, `PATCH /v1/provider-apps/{id}`, `POST /v1/domains`, `PATCH /v1/domains/{id}`, `DELETE /v1/domains/{id}`, `POST /v1/domains/{id}/check`, `POST /v1/domains/{id}/records`, `PUT /v1/domains/cloudflare-token`, `DELETE /v1/domains/cloudflare-token` | Yes | Yes | No | No |
| `resources.read` | workspace | See the mailboxes, personas, offers and provider apps you may see: your own, shared ones and the instance's; for Owners and Admins, also that members' private mailboxes exist. On the connect screen: your own mailboxes and the shared ones; on the Mailboxes screen, their health and today's sending (Owners and Admins also that of members' private mailboxes). See the workspace's sequences, their versions and their enrolments; see its offers (shared within the workspace), each version and its approved answers; see the personas you may see (your own and the shared ones) and each version, and your own conversation with the persona agent about one; see the persona and sequence templates of the shared library (BuildBase Collections) | `GET /v1/resources`, `GET /v1/mailboxes`, `GET /v1/mailboxes/health`, `GET /v1/sequences`, `GET /v1/sequences/{id}`, `GET /v1/sequences/{id}/enrollments`, `GET /v1/offers`, `GET /v1/offers/{id}`, `GET /v1/personas`, `GET /v1/personas/{id}`, `GET /v1/personas/{id}/agent`, `GET /v1/template-library/personas`, `GET /v1/template-library/sequences` | Yes | Yes | Yes | Yes |
| `resources.share` | workspace | Share or un-share a resource you own | `PUT /v1/resources/{type}/{id}/scope` | Yes | Yes | Yes | No |
| `mailboxes.connect` | workspace | Connect your own mailboxes (through a provider app's OAuth flow, or with SMTP and IMAP) and remove the ones you connected; resume a mailbox the bounce rate paused (your own, or any as an Owner or Admin); saving an SMTP password and removing a mailbox need a recent sign-in | `GET /v1/mailboxes/connect-options`, `POST /v1/mailboxes/oauth/start`, `POST /v1/mailboxes/smtp`, `DELETE /v1/mailboxes/{id}`, `POST /v1/mailboxes/{id}/resume` | Yes | Yes | Yes | No |
| `campaigns.launch` | workspace | Create sequences (also by starting from a sequence template of the shared library) and save new versions of them, enrol a contact in a sequence (from your own mailboxes or a shared one; never another member's private mailbox) and stop an enrolment | `POST /v1/sequences`, `PUT /v1/sequences/{id}`, `POST /v1/sequences/{id}/enrollments`, `POST /v1/enrollments/{id}/stop`, `POST /v1/template-library/sequences/{id}/start` | Yes | Yes | Yes | No |
| `offers.update` | workspace | Edit offers and personas (docs/REFERENCE.md): create offers and save new versions of them, have the agent draft an offer from a product page, and save or remove an offer's approved answers (from the inbox composer or the offer editor); create personas (personal or shared, or personal by starting from a persona template of the shared library) and save new versions of the ones you may see; talk to the persona agent about one (it may read the product's pages and changes a draft you save) and start that conversation over | `POST /v1/offers`, `PUT /v1/offers/{id}`, `POST /v1/offers/draft`, `POST /v1/offers/{id}/answers`, `DELETE /v1/offers/{id}/answers/{number}`, `POST /v1/personas`, `PUT /v1/personas/{id}`, `POST /v1/personas/{id}/agent/messages`, `DELETE /v1/personas/{id}/agent`, `POST /v1/template-library/personas/{id}/start` | Yes | Yes | Yes | No |
| `threads.read_shared` | workspace | Read the inbox: the threads of the mailboxes you may see (your own and the shared ones; a member's private mailbox only for its owner, and for Owners and Admins only when the workspace's `private_mailboxes` setting allows, each read audited), their counts (Owners and Admins also count private mailboxes), search, live updates and your saved views | `GET /v1/threads`, `GET /v1/threads/counts`, `GET /v1/threads/{id}`, `GET /v1/drafts`, `GET /v1/drafts/{id}`, `GET /v1/drafts/{id}/versions`, `GET /v1/search`, `POST /v1/live/tickets`, `GET /v1/saved-views`, `PUT /v1/saved-views/{name}`, `DELETE /v1/saved-views/{name}` | Yes | Yes | Yes | Yes |
| `threads.label` | workspace | Pick the intent of a reply in a thread you may read (Needs a look, or a correction); its actions run as triage's do | `PUT /v1/threads/{id}/intent` | Yes | Yes | Yes | No |
| `drafts.approve` | workspace | Approve, edit, rewrite, undo and discard the reply drafts of your own mailboxes (a private mailbox's drafts only its owner may approve); read a draft needs `threads.read_shared` | `POST /v1/drafts/{id}/approve`, `POST /v1/drafts/{id}/undo`, `PUT /v1/drafts/{id}/body`, `POST /v1/drafts/{id}/rewrite`, `POST /v1/drafts/{id}/discard` | Yes | Yes | Yes | Yes |
| `drafts.approve_shared` | workspace | Also approve (and edit, rewrite, undo, discard) the drafts of shared mailboxes you do not own, and list the shared drafts waiting for approval; the routes above check it beside `drafts.approve` | `GET /v1/drafts/waiting` | Yes | Yes | No | Yes |
| `ownership.manage` | workspace | Pick who receives a departed member's items; see private mailboxes' existence, health and counts (their content only when the workspace's `private_mailboxes` setting allows, each read audited). The transfer needs a recent sign-in | `GET /v1/ownership/transfers`, `POST /v1/ownership/transfers` | Yes | Yes | No | No |
| `instance_settings.read` | instance | Read the instance's settings and list its provider apps | `GET /v1/settings/{section}/instance`, `GET /v1/provider-apps/instance` | Instance admin only | | | |
| `instance_settings.update` | instance | Change the instance's settings, save BuildBase's webhook signing secret, provision the BuildBase workspaces no webhook provisioned, and add, edit, disable or enable the provider apps every workspace may use (needs a recent sign-in) | `PUT /v1/settings/{section}/instance`, `PUT /v1/webhooks/buildbase/secret`, `POST /v1/provisioning/backfill`, `POST /v1/provider-apps/instance`, `PATCH /v1/provider-apps/instance/{id}` | Instance admin only | | | |

Routes marked `public` check no key: sign-in (`/v1/auth/*`), first-run setup (`/v1/setup/*`, guarded by SETUP_TOKEN or an instance admin), `/health`, `/config.json`, `/openapi.json`, `POST /v1/webhooks/buildbase`, which checks BuildBase's signature instead, and `GET /v1/live` (the inbox's WebSocket, opened with a one-time ticket from `POST /v1/live/tickets`), and `GET /v1/mailboxes/oauth/callback`, where Google and Microsoft send the person back after they sign in: the one-time OAuth state stands for the member who started (it is not in `openapi.json`, since it answers a redirect). `apps/api/openapi.json` shows each route's key as `x-permission`, and `x-recent-sign-in` on routes that need a sign-in within `RECENT_SIGNIN_FOR_SENSITIVE_MINUTES`.

The workspace's creator (Owner) holds every key the organisation defines, whatever the role maps say.

## Keys still to come

These rows of the permission table in `docs/REFERENCE.md` get their keys when the feature that needs them adds its routes; the names below are proposals that feature confirms by moving the row into the table above.

| Proposed key | REFERENCE.md row | Owner | Admin | Member | Reviewer |
| --- | --- | --- | --- | --- | --- |
| `mailboxes.send_shared` | Send from shared mailboxes | Yes | Yes | Yes | No |
| `sending_rules.update` | Sending rules and autopilot | Yes | Yes | No | No |
| `data.export` | Export data | Yes | Yes | No | No |

Members and billing are managed in BuildBase's own screens and need no key of ours.

## Roles

BuildBase's roles map to the roles in `docs/REFERENCE.md`: the workspace's creator is the Owner; create the roles `admin`, `member` and `reviewer` (BuildBase's defaults `admin`, `editor` and `viewer` work too, granted as Admin, Member and Reviewer above).

## Setting it up in the BuildBase console

1. Open the BuildBase console for the organisation whose ids are saved in setup (F-009).
2. **Access control: custom permissions.** Add each workspace key from the first table (`events.read`, `dead_letters.replay`, `settings.read`, `settings.update`, `resources.read`, `resources.share`, `mailboxes.connect`, `campaigns.launch`, `offers.update`, `threads.read_shared`, `threads.label`, `drafts.approve`, `drafts.approve_shared`, `ownership.manage`) with the description from the table. Do not add `instance_*` keys.
3. **Access control: roles.** For each role, grant the keys marked Yes in its column. A workspace can override the map for its own roles; the API reads the workspace's map first, then the organisation's.
4. **Webhooks.** Add an endpoint at `https://<API host>/v1/webhooks/buildbase` (staging: the API Worker on `zorli.workers.dev`, see `docs/infrastructure.md`) with the events `workspace.created`, `workspace.deleted`, `workspace.member_added`, `workspace.member_removed` and `workspace.member_role_changed`. Copy the endpoint's signing secret.
5. **Save the signing secret.** Signed in as the instance admin, within `RECENT_SIGNIN_FOR_SENSITIVE_MINUTES` of signing in, send it to `PUT /v1/webhooks/buildbase/secret` as `{ "secret": "<the secret>" }`. It is stored encrypted in the instance vault as `buildbase.webhook_secret` and never shown again (only its last 4 characters). Until it is saved, the webhook answers 503 `webhook.not_configured` and BuildBase retries.
6. Create a workspace in BuildBase. The `workspace.created` webhook provisions it; its members can then use it. A workspace created before step 5 was never provisioned (CR-027): resend its `workspace.created` delivery from the console if it offers that, or create the workspace again.

## What the webhooks do

| BuildBase event | What happens |
| --- | --- |
| `workspace.created` | The workspace is provisioned once: our `ws_` id, its record and `workspace.provisioned`. |
| `workspace.deleted` | The workspace is archived: no request can act in it, background work stops (`workspace.archived`). |
| `workspace.member_added`, `workspace.member_removed`, `workspace.member_role_changed` | `member.role_changed` (version 2) in the workspace: joined, left or changed role. When a member leaves, everything they own waits for a new owner: their mailboxes are disconnected and their personal items are seen by no one until an Owner or Admin gives them to another member (`POST /v1/ownership/transfers`); mailboxes then wait for the new owner to reconnect them. A member who comes back first gets their items back. |
| Anything else | Acknowledged and ignored. |

A delivery without a valid signature, or signed more than `WEBHOOK_REPLAY_WINDOW_SECONDS` from now, is refused with 401 and logged, and changes nothing. A delivery sent again (BuildBase's retries, or a replay within the window) is acknowledged as a duplicate and changes nothing.
