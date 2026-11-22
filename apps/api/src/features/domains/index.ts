/**
 * Sending domains and DNS checks (F-022): a workspace's domains, their MX,
 * SPF, DKIM and DMARC records checked over DNS-over-HTTPS on add, on demand
 * and daily, the record to add for each that fails, the main domain kept
 * out of cold campaigns, and missing SPF and DMARC written through the
 * workspace's Cloudflare token. The routes are in `./http/`. For the
 * features that follow:
 *
 * - the send interface (T-030) and the sequence engine (T-039) ask
 *   `sendingAllowed` before each send, after `usableMailbox`; it refuses
 *   while the domain fails, so a failure pauses its mailboxes;
 * - notifications (T-038) turn `domain.failed` into a message to the owners
 *   of the mailboxes it names.
 */
export { recheckSendingDomains } from "./recheck.ts";
export { DOMAIN_ERRORS } from "./errors.ts";
export { sendingAllowed, type SendingRequest, type SendPurpose } from "./gate.ts";
export { domainRoutes, DOMAINS_READ, DOMAINS_UPDATE, setDomainsClock } from "./http/index.ts";
export { setDomainsFetch } from "./network.ts";
export { dnsResolverSection, domainSettings, sendingDomainsSection } from "./settings.ts";
export type { DnsAnswer, DnsRecordType, DnsResolver } from "./dns/resolver.ts";
