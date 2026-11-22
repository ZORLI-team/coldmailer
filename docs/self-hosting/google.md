# Google app (Gmail and Google Workspace)

Mailboxes at Google sign in through an OAuth app you register in Google Cloud: a **provider app** in coldmailer's terms. An instance admin can add one for every workspace on the instance; a workspace admin can add one for their own workspace (for example one per client).

coldmailer asks Google for these scopes:

| Scope                                            | Why                            |
| ------------------------------------------------ | ------------------------------ |
| `https://www.googleapis.com/auth/gmail.readonly` | Read replies and sync threads  |
| `https://www.googleapis.com/auth/gmail.send`     | Send from the mailbox          |
| `openid`, `email`, `profile`                     | The mailbox's address and name |

`gmail.readonly` is a **restricted** scope. An app whose user type is **Internal** (people in one Google Workspace organisation) can use it without Google's verification, which is why self-hosters should register an Internal app in the Google Workspace that owns the mailboxes. An **External** app works too, but until Google has verified it (a security assessment for restricted scopes) it stays in Testing, and Google ends its sign-ins after 7 days, so its mailboxes need reconnecting every week. Personal `@gmail.com` mailboxes can only use an External app.

## 1. Find the redirect URI

In the app: **Settings** > **Provider apps** > **Add a provider app** > **Google**. The form shows the **Redirect URI** to register, `<api>/v1/mailboxes/oauth/callback`, where `<api>` is your API's address. Leave the form open.

## 2. Register the app in Google Cloud

Signed in to the [Google Cloud console](https://console.cloud.google.com/) as an admin of the Google Workspace that owns the mailboxes:

1. Create a project (or pick one).
2. **APIs & Services** > **Library**: enable the **Gmail API**.
3. **Google Auth Platform** (the OAuth consent screen): set the app's name and support address; under **Audience** pick **Internal** (or External, see above); under **Data access** add the five scopes in the table.
4. **Google Auth Platform** > **Clients** > **Create client**, type **Web application**. Under **Authorized redirect URIs** add the redirect URI from step 1, exactly. Create it and copy the **client id** and **client secret**.

## 3. Save it in coldmailer

Back in the form: a name your team will recognise, the client id and secret (kept encrypted; only the last four characters are shown again), the user type you chose and, for External, whether it is in Testing or In production. Choose who may use it: this workspace, or (as the instance admin) every workspace. Save.

Members then connect mailboxes from **Mailboxes** > **Connect** > **Connect with Google**.

## 4. Push instead of polling (optional)

Without more setup, coldmailer checks Google mailboxes for new mail on a schedule. For near-instant replies, let Gmail push changes through Google Cloud Pub/Sub:

1. In the same Google Cloud project, enable the **Cloud Pub/Sub API** and create a topic, for example `gmail-push`.
2. On the topic, grant `gmail-api-push@system.gserviceaccount.com` the **Pub/Sub Publisher** role, so Gmail may publish to it.
3. Edit the provider app in coldmailer and set **Pub/Sub topic** to `projects/<project id>/topics/<topic>`. Once saved, the provider app shows its **push endpoint**.
4. Create a **push** subscription on the topic with that push endpoint as its URL and **Enable authentication** turned on, with a service account of the topic's own project (`…@<project-id>.iam.gserviceaccount.com`). The API accepts only pushes signed by Google for that exact URL, by a service account of the project named in the app's topic.

Mailboxes connected through the app start watching their inbox at their next sync.

## When you move to your own domain

Add the new redirect URI (`https://api.<your domain>/v1/mailboxes/oauth/callback`) to the client before you switch, keep the old one until the move is checked, then remove it. Update the push subscription's URL too ([domains.md](domains.md)).
