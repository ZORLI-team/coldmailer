/** Error codes of tracking domains (F-045). */
import { defineErrorCode } from "@ce/core/errors";

export const TRACKING_DOMAIN_ERRORS = Object.freeze({
  invalid: defineErrorCode("tracking_domain.invalid", {
    kind: "permanent",
    status: 400,
    description:
      "That is not a hostname. Enter a subdomain of your website's domain, such as track.brightside.com.",
  }),
  invalidWebsite: defineErrorCode("tracking_domain.invalid_website", {
    kind: "permanent",
    status: 400,
    description: "The website must be an https address, such as https://brightside.com.",
  }),
  alreadyAdded: defineErrorCode("tracking_domain.already_added", {
    kind: "permanent",
    status: 409,
    description: "This hostname is already a tracking domain. Pick another subdomain.",
  }),
  limitReached: defineErrorCode("tracking_domain.limit_reached", {
    kind: "permanent",
    status: 422,
    description:
      "This workspace holds the most tracking domains it may. Remove one it no longer uses.",
  }),
  notFound: defineErrorCode("tracking_domain.not_found", {
    kind: "permanent",
    status: 404,
    description: "This workspace has no such tracking domain.",
  }),
  notConfigured: defineErrorCode("tracking_domain.not_configured", {
    kind: "permanent",
    status: 409,
    description:
      "Tracking domains are not set up on this instance yet. An instance admin connects Cloudflare for SaaS under Settings, Tracking domains.",
  }),
  wouldLockOut: defineErrorCode("tracking_domain.would_lock_out", {
    kind: "permanent",
    status: 422,
    description:
      "This API's own address is not on that zone, so connecting it would stop the API from answering here. Set API_BASE_URL to the API's address and deploy again, or pick the zone the API is on.",
  }),
  noCnameTarget: defineErrorCode("tracking_domain.no_cname_target", {
    kind: "permanent",
    status: 422,
    description:
      "The zone has no fallback origin for its custom hostnames. Set one in Cloudflare (SSL/TLS, Custom Hostnames), or name the CNAME target.",
  }),
  cloudflareRefused: defineErrorCode("tracking_domain.cloudflare_refused", {
    kind: "permanent",
    status: 422,
    description:
      "Cloudflare refused the token or the change. Check that the token is active and may edit SSL and Certificates (custom hostnames) on the zone.",
  }),
  cloudflareUnavailable: defineErrorCode("tracking_domain.cloudflare_unavailable", {
    kind: "retryable",
    status: 502,
    description: "Cloudflare did not answer. Try again in a moment.",
  }),
});
