/** Error codes of sending domains (F-022). */
import { defineErrorCode } from "@ce/core/errors";

export const DOMAIN_ERRORS = Object.freeze({
  invalid: defineErrorCode("domain.invalid", {
    kind: "permanent",
    status: 400,
    description: "That is not a domain. Enter only the part after the @, such as trybrightside.co.",
  }),
  alreadyAdded: defineErrorCode("domain.already_added", {
    kind: "permanent",
    status: 409,
    description: "This domain is already in the workspace's sending domains.",
  }),
  limitReached: defineErrorCode("domain.limit_reached", {
    kind: "permanent",
    status: 422,
    description:
      "This workspace holds the most sending domains it may. Remove one it no longer uses.",
  }),
  notFound: defineErrorCode("domain.not_found", {
    kind: "permanent",
    status: 404,
    description: "This workspace has no such sending domain.",
  }),
  notAdded: defineErrorCode("domain.not_added", {
    kind: "permanent",
    status: 422,
    description:
      "This mailbox's domain is not a sending domain yet. Add it under Mailboxes, Sending domains, and pass its checks.",
  }),
  notPassing: defineErrorCode("domain.checks_failing", {
    kind: "permanent",
    status: 422,
    description:
      "This mailbox's domain does not pass its MX, SPF, DKIM and DMARC checks, so its sends are paused. Add the missing records, then check it again.",
  }),
  mainDomain: defineErrorCode("domain.main_domain_blocked", {
    kind: "permanent",
    status: 422,
    description:
      "This is the workspace's main domain, which is blocked for cold campaigns so everyday email stays safe. Send from another domain.",
  }),
  tooManyMailboxes: defineErrorCode("domain.too_many_mailboxes", {
    kind: "permanent",
    status: 422,
    description:
      "This domain already has the most mailboxes that may send cold email from it. Send from a mailbox on another domain.",
  }),
  cloudflareNotConnected: defineErrorCode("domain.cloudflare_not_connected", {
    kind: "permanent",
    status: 409,
    description: "Save a Cloudflare API token with DNS edit access first.",
  }),
  cloudflareRefused: defineErrorCode("domain.cloudflare_refused", {
    kind: "permanent",
    status: 422,
    description:
      "Cloudflare refused the token or the change. Check that the token is active and may edit DNS for this domain's zone.",
  }),
  cloudflareUnavailable: defineErrorCode("domain.cloudflare_unavailable", {
    kind: "retryable",
    status: 502,
    description: "Cloudflare did not answer. Try again in a moment.",
  }),
  zoneNotFound: defineErrorCode("domain.zone_not_found", {
    kind: "permanent",
    status: 422,
    description:
      "No zone in this Cloudflare account holds this domain. Add the records at your DNS host instead.",
  }),
  notWritable: defineErrorCode("domain.record_not_missing", {
    kind: "permanent",
    status: 409,
    description:
      "Only a missing SPF or DMARC record is written for you. Check the domain again, or change the record at your DNS host.",
  }),
  spfUnknown: defineErrorCode("domain.spf_unknown", {
    kind: "permanent",
    status: 422,
    description:
      "The SPF record depends on your mail provider, and this domain has no Google or Microsoft mailbox to name it from. Add the SPF record your provider gives you.",
  }),
});
