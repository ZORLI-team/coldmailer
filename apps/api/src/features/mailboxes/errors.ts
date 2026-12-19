/** Error codes of mailbox connection (F-018). */
import { defineErrorCode } from "@ce/core/errors";

export const MAILBOX_ERRORS = Object.freeze({
  addressTaken: defineErrorCode("mailbox.address_taken", {
    kind: "permanent",
    status: 409,
    description:
      "This address is already connected in another workspace. A mailbox belongs to one workspace: remove it there first, or connect another address.",
  }),
  connectedByAnother: defineErrorCode("mailbox.connected_by_another_member", {
    kind: "permanent",
    status: 409,
    description:
      "Someone else in this workspace has already connected this address. Ask them to share it, or to remove it first.",
  }),
  providerUnavailable: defineErrorCode("mailbox.provider_unavailable", {
    kind: "permanent",
    status: 503,
    description:
      "This server cannot connect this kind of mailbox yet: its mail adapter is not installed.",
  }),
  providerAppUnusable: defineErrorCode("mailbox.provider_app_unusable", {
    kind: "permanent",
    status: 422,
    description:
      "That provider app is disabled, Broken or its secret has expired. Pick another app, or ask an admin to fix it in Settings.",
  }),
  otherPerson: defineErrorCode("mailbox.oauth_other_person", {
    kind: "permanent",
    status: 403,
    description:
      "The sign-in finished in a browser that is not signed in as the person who started connecting, so nothing was connected. Sign in to the app in this browser as that person and connect again.",
  }),
  stateInvalid: defineErrorCode("mailbox.oauth_state_invalid", {
    kind: "permanent",
    status: 400,
    description:
      "This sign-in has expired or was already used. Start connecting the mailbox again.",
  }),
  accessDenied: defineErrorCode("mailbox.oauth_denied", {
    kind: "permanent",
    status: 400,
    description:
      "The provider did not grant mail access. Connect again and approve every permission asked for.",
  }),
  providerFailed: defineErrorCode("mailbox.provider_failed", {
    kind: "retryable",
    status: 502,
    description: "The provider did not answer in time. Wait a minute and connect again.",
  }),
  portNotAllowed: defineErrorCode("mailbox.port_not_allowed", {
    kind: "permanent",
    status: 400,
    description:
      "Use SMTP port 465 or 587 and IMAP port 993. Other ports, such as 25, are not supported.",
  }),
  credentialsRefused: defineErrorCode("mailbox.credentials_refused", {
    kind: "permanent",
    status: 422,
    description:
      "The mail server refused this address and password. Check them; many hosts need an app password.",
  }),
  serverUnreachable: defineErrorCode("mailbox.server_unreachable", {
    kind: "permanent",
    status: 422,
    description:
      "The mail server could not be reached over TLS at this host and port. Check the server name and port.",
  }),
  addressUnproven: defineErrorCode("mailbox.address_unproven", {
    kind: "permanent",
    status: 409,
    description:
      "A check email with a 6-digit code was sent to this address, but this account's inbox did not show it. Find the email and enter its code to connect the mailbox.",
  }),
  codeInvalid: defineErrorCode("mailbox.code_invalid", {
    kind: "permanent",
    status: 422,
    description:
      "That code is wrong or has expired. Check the latest check email, or connect again without a code to get a new one.",
  }),
  checksLimited: defineErrorCode("mailbox.checks_limited", {
    kind: "permanent",
    status: 429,
    description:
      "Too many check emails were sent for this address in the last hour. Use the code in the latest one, or try again later.",
  }),
  limitReached: defineErrorCode("mailbox.limit_reached", {
    kind: "permanent",
    status: 422,
    description: "This workspace has the most mailboxes it may connect. Remove one first.",
  }),
  originNotAllowed: defineErrorCode("mailbox.origin_not_allowed", {
    kind: "permanent",
    status: 400,
    description:
      "Connect mailboxes from the app: this request came from an address it does not know.",
  }),
  workspaceInactive: defineErrorCode("mailbox.workspace_inactive", {
    kind: "permanent",
    status: 403,
    description:
      "This workspace is archived: its mailboxes cannot be connected, synced or sent from.",
  }),
  notUsable: defineErrorCode("mailbox.not_usable", {
    kind: "permanent",
    status: 409,
    description:
      "This mailbox cannot sync or send: it was removed, it waits for its owner to reconnect it, or its workspace is archived.",
  }),
  notOwner: defineErrorCode("mailbox.not_owner", {
    kind: "permanent",
    status: 403,
    description: "Only the person who connected this mailbox can remove it.",
  }),
});
