# Microsoft app (Microsoft 365 and Outlook)

Mailboxes at Microsoft sign in through an app you register in Microsoft Entra: a **provider app** in coldmailer's terms. An instance admin can add one for every workspace on the instance; a workspace admin can add one for their own workspace.

coldmailer asks Microsoft Graph for these delegated permissions:

| Permission | Why |
| --- | --- |
| `Mail.Read` | Read replies and sync threads |
| `Mail.Send` | Send from the mailbox |
| `User.Read` | The mailbox's address and name |
| `offline_access` | A refresh token, so the mailbox stays connected |
| `openid` | Sign-in |

## 1. Find the redirect URI

In the app: **Settings** > **Provider apps** > **Add a provider app** > **Microsoft**. The form shows the **Redirect URI** to register, `<api>/v1/mailboxes/oauth/callback`, where `<api>` is your API's address. Leave the form open.

## 2. Register the app in Microsoft Entra

In the [Microsoft Entra admin center](https://entra.microsoft.com/), as someone allowed to register apps:

1. **App registrations** > **New registration**. Name it, and under **Supported account types** choose:
   - **Accounts in this organizational directory only** (single tenant) when every mailbox belongs to your own Microsoft 365 organisation; or
   - **Accounts in any organizational directory** (multi-tenant) when mailboxes of other organisations (clients) will connect.
2. Under **Redirect URI** pick the platform **Web** and paste the redirect URI from step 1. Register.
3. From **Overview**, copy the **Application (client) ID** and, for a single-tenant app, the **Directory (tenant) ID**.
4. **API permissions** > **Add a permission** > **Microsoft Graph** > **Delegated permissions**: add the five permissions in the table. If your organisation requires it, **Grant admin consent**; otherwise each person consents when they connect their mailbox.
5. **Certificates & secrets** > **New client secret**. Choose how long it lasts and copy its **Value** (not its Secret ID) at once: Entra shows it only now.

## 3. Save it in coldmailer

Back in the form: a name your team will recognise, the client id, the client secret (kept encrypted; only the last four characters are shown again), single or multi-tenant and, for single tenant, the tenant id (or the tenant's domain, such as `contoso.com`). Add the secret's expiry date: coldmailer warns before it runs out, because Entra secrets expire and the mailboxes stop syncing when it does. Choose who may use the app, then save.

Members then connect mailboxes from **Mailboxes** > **Connect** > **Connect with Microsoft**. Microsoft tells the API about new mail through Graph change notifications sent to the API's own address; nothing more is needed.

## Before the secret expires

Make a new client secret in Entra (step 2.5), edit the provider app in coldmailer, paste the new secret and its expiry date, and save. The old secret can then be deleted in Entra.

## When you move to your own domain

Add the new redirect URI (`https://api.<your domain>/v1/mailboxes/oauth/callback`) under **Authentication** before you switch, keep the old one until the move is checked, then remove it ([domains.md](domains.md)).
