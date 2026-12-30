/**
 * The HTTP route registry (docs/ARCHITECTURE.md, Extension points). A feature
 * plugs in with one line: `register(api, "/v1/<feature>", featureRoutes)`.
 * Every route names a permission or `public`; `register` refuses any other.
 */
import { googleOAuth } from "@ce/adapters/mail/gmail";
import { smtpImapTester } from "@ce/adapters/mail/smtp-imap";
import { connect } from "cloudflare:sockets";
import type { RuntimeConfigSource } from "../../config/index.ts";
import { draftRoutes, threadDraftRoutes } from "../../features/approval/http/index.ts";
import {
  campaignGuard,
  campaignOfferSource,
  campaignRoutes,
  campaignUsage,
  claimedCompanyDirectory,
  dncList,
} from "../../features/campaigns/index.ts";
import { mailboxToolRoutes } from "../../features/mailbox-tools/index.ts";
import { companyDetailsSection, senderDetailsRoutes } from "../../features/merge-tags/index.ts";
import {
  BOOKING_WEBHOOK_PREFIX,
  bookingConnectionRoutes,
  upcomingMeetingGuard,
} from "../../features/bookings/index.ts";
import { placeRoutes } from "../../features/places/index.ts";
import { sendQueueRoutes } from "../../features/send-queue/index.ts";
import { mailboxHealthRoutes } from "../../features/mailbox-health/index.ts";
import {
  dnsResolverSection,
  domainRoutes,
  sendingDomainsSection,
} from "../../features/domains/index.ts";
import {
  mailboxCounter,
  mailboxLister,
  mailboxRoutes,
  mailServerTesters,
  oauthConnectors,
} from "../../features/mailboxes/index.ts";
import {
  LIVE_PATH,
  liveRoutes,
  savedViewRoutes,
  searchRoutes,
  threadRoutes,
} from "../../features/inbox/index.ts";
import { agentWorkSection } from "../../features/tasks/replies/setting.ts";
import { draftingSources, replyVoiceSection } from "../../features/drafting/index.ts";
import { companyDirectoryRoutes } from "../../features/company-directory/index.ts";
import {
  companyRoutes,
  contactDirectory,
  contactSource,
  importRoutes,
} from "../../features/import/index.ts";
import { contactFindingSection, contactRoutes } from "../../features/contacts/index.ts";
import { fitRoutes } from "../../features/fit/index.ts";
import { ownSignalRoutes } from "../../features/site-signals/index.ts";
import { TASK_API } from "../../features/tasks/index.ts";
import { attributeRoutes } from "../../features/attributes/index.ts";
import { outreachDirectory } from "../../features/inbound/directory.ts";
import { winRoutes } from "../../features/wins/index.ts";
import { goalRoutes } from "../../features/goals/index.ts";
import { offerRoutes, offerSource } from "../../features/offers/index.ts";
import { personaRoutes } from "../../features/personas/index.ts";
import { calibrationRoutes, emailGroupRoutes, reviewRoutes } from "../../features/review/index.ts";
import { autoApprovalRoutes } from "../../features/review/http/index.ts";
import { resultRoutes } from "../../features/results/index.ts";
import {
  trackingDomainRoutes,
  trackingDomainsSection,
  trackingHostRoutes,
} from "../../features/tracking-domains/index.ts";
import {
  CLICK_PATH,
  OPEN_PATH,
  serveClick,
  serveOpen,
  trackingRoutes,
  trackingSection,
} from "../../features/tracking/index.ts";
import {
  apiKeyRoutes,
  withApiKeys,
  withApiKeysCaller,
  withApiKeysRecentSignIn,
} from "../../features/api-keys/index.ts";
import { webhookEndpointRoutes } from "../../features/webhooks-out/index.ts";
import {
  agentDiscoveryRoutes,
  agentTokenRoutes,
  MCP_PATH,
  MCP_TOKEN_PREFIX,
  agentClientSection,
  agentProfileRoutes,
  mcpConnectionRoutes,
  mcpRoutes,
  WELL_KNOWN_PATH,
} from "../../mcp/index.ts";
import { exportRoutes, peopleRoutes } from "../../features/data-rights/index.ts";
import { billingSection } from "../../platform/billing/index.ts";
import { templateLibraryRoutes } from "../../features/templates-library/index.ts";
import { providerAppMailboxes, providerAppRoutes } from "../../features/provider-apps/index.ts";
import { sendingSection } from "../../features/send/index.ts";
import { sendRoutes } from "../../features/send/http/index.ts";
import {
  enrollmentRoutes,
  SEQUENCE_SETTINGS_SECTIONS,
  sequenceRoutes,
} from "../../features/sequences/index.ts";
import { enrollmentGuards } from "../../features/sequences/guards.ts";
import { doNotContactLists } from "../../features/import/index.ts";
import { UNSUBSCRIBE_PATH } from "../../features/suppression/index.ts";
import {
  UNSUBSCRIBE_HOST_PATH,
  unsubscribeHostHandler,
} from "../../features/suppression/hosts/index.ts";
import { workspaceMailboxes } from "../../objects/mailbox-coordinator/archive.ts";
import { timedFetch } from "../../observability/outgoing.ts";
import { tokenRefreshers } from "../../objects/mailbox-coordinator/refresher.ts";
import { setWorkspaceDirectory } from "../../platform/buildbase/index.ts";
import { ownershipRoutes, resourceRoutes } from "../../platform/ownership/http/index.ts";
import { privateMailboxesSection, resourceUsage } from "../../platform/ownership/index.ts";
import { provisionedWorkspaces } from "../../platform/provisioning/index.ts";
import { settingsSections } from "../../platform/settings/index.ts";
import { setupConfigSource } from "../../platform/setup/index.ts";
import { register, setIdempotency, setPermissionGuard, setRecentSignInGuard } from "../registry.ts";
import { IDEMPOTENCY_PARAMETER, idempotencyMiddleware } from "../middleware/idempotency.ts";
import type { Api } from "../types.ts";
import { authRoutes, requirePermission, requireRecentSignIn, sessionCaller } from "./auth/index.ts";
import { deploymentRoutes } from "./deployment/index.ts";
import { deadLetterRoutes, eventRoutes, setCallerResolver } from "./events/index.ts";
import { platformRoutes } from "./platform/index.ts";
import { provisioningRoutes } from "./provisioning/index.ts";
import { settingsRoutes } from "./settings/index.ts";
import { setupGate, setupRoutes } from "./setup/index.ts";
import { unsubscribePages, unsubscribeRoutes } from "./unsubscribe/index.ts";
import { bookingWebhookRoutes } from "./webhooks/bookings/index.ts";
import { buildBaseWebhookRoutes } from "./webhooks/buildbase/index.ts";
import { GMAIL_PUSH_PREFIX, gmailWebhookRoutes } from "./webhooks/gmail/index.ts";

/** Where `/config.json` and CORS read the runtime config: variables, and BuildBase's ids from setup (T-013). */
export const runtimeConfigSource: RuntimeConfigSource = setupConfigSource;

// Sign-in and sessions (T-014): BuildBase decides who may call each route.
// Public API keys (T-061): a request with `Authorization: Bearer cmk.…` is the key's, else the session's.
setPermissionGuard(withApiKeys(requirePermission));
setIdempotency({ middleware: idempotencyMiddleware, parameter: IDEMPOTENCY_PARAMETER });
setRecentSignInGuard(withApiKeysRecentSignIn(requireRecentSignIn));
export const sessionOrKeyCaller = withApiKeysCaller(sessionCaller);
setCallerResolver(sessionOrKeyCaller);
// Workspaces provisioned from BuildBase's webhooks (T-015).
setWorkspaceDirectory(provisionedWorkspaces);
// Whether admins may read private mailboxes' content (T-016, AC-F013-4).
settingsSections.define(privateMailboxesSection);
// Mailboxes (T-023): the coordinators stop on `workspace.archived`; provider apps count them.
workspaceMailboxes.define(mailboxLister);
providerAppMailboxes.define(mailboxCounter);
// Gmail (T-025): Google's OAuth connects Gmail mailboxes, and the coordinators refresh their tokens.
const google = googleOAuth(timedFetch((input, init) => fetch(input, init)));
oauthConnectors.define("google", google.connector);
tokenRefreshers.define("google", google.refresher);
// SMTP and IMAP (T-026): both servers are signed in to over Workers' TCP sockets before a mailbox is saved.
mailServerTesters.define(smtpImapTester((address, options) => connect(address, options)));
// Sending domains (T-028): the workspace's main domain, and the resolver the DNS checks ask.
settingsSections.define(sendingDomainsSection).define(dnsResolverSection);
// Send interface (T-030): sending values (pacing, first-email lint); reply voice (CR-139).
settingsSections.define(sendingSection).define(replyVoiceSection).define(agentWorkSection);
// AI agents (CR-111): the BuildBase auth client agents sign in with; its secret is in the vault.
settingsSections.define(agentClientSection);
// Sequence engine (T-039; CR-123): send window, footer, pause all, and test mode (staging, instance).
for (const section of SEQUENCE_SETTINGS_SECTIONS) settingsSections.define(section);
// Merge tags (CR-164): what {{our_...}} says, one value for the workspace.
settingsSections.define(companyDetailsSection);
// Campaigns (T-053): a reply in a campaign's thread is drafted from the offer that campaign sells.
draftingSources.define("offer", "campaigns", campaignOfferSource);
// Offers (T-043): reply drafts read the workspace's offer and its approved answers (CR-054).
draftingSources.define("offer", "offers", offerSource);
// Prospect import (T-047): imported people are known to the outreach filter and fill the contact
// layer of reply drafts (CR-050, CR-054).
outreachDirectory.define(contactDirectory);
draftingSources.define("contact", "contacts", contactSource);
// Contact finding (T-050): which addresses may be enrolled.
settingsSections.define(contactFindingSection);
// Campaigns (T-053): do-not-contact domains and company claims guard every enrolment, imports skip
// those domains, mail from a claimed company is known, and a resource a campaign uses stays shared.
enrollmentGuards.define("campaigns", campaignGuard);
// Booked meetings (CR-158): nobody at a company with a meeting ahead is enrolled.
enrollmentGuards.define("bookings", upcomingMeetingGuard);
doNotContactLists.define(dncList);
outreachDirectory.define(claimedCompanyDirectory);
resourceUsage.define(campaignUsage);
// Tracking domains (T-057): the instance's Cloudflare for SaaS zone and CNAME target.
settingsSections.define(trackingDomainsSection);
// Link and open tracking (T-058): the workspace's switches, and the click and open paths of tracking hosts.
settingsSections.define(trackingSection);
trackingHostRoutes.define(CLICK_PATH, serveClick);
trackingHostRoutes.define(OPEN_PATH, serveOpen);
// Unsubscribe on tracking domains (T-060): the same `/u/` pages on the workspace's tracking host.
trackingHostRoutes.define(UNSUBSCRIBE_HOST_PATH, unsubscribeHostHandler(unsubscribePages));
// Hosted mode (T-064): whether the instance bills its workspaces; self-host (the default) does not.
settingsSections.define(billingSection);

export function registerRoutes(api: Api): void {
  // Before setup, every route except setup and health answers 503 (T-013).
  api.use(setupGate(api));
  register(api, "/", platformRoutes);
  register(api, "/v1/events", eventRoutes);
  register(api, "/v1/dead-letters", deadLetterRoutes);
  register(api, "/v1/settings", settingsRoutes);
  register(api, "/v1/setup", setupRoutes);
  register(api, "/v1/auth", authRoutes);
  register(api, "/v1/webhooks/buildbase", buildBaseWebhookRoutes);
  register(api, "/v1/provisioning", provisioningRoutes);
  // Deployment settings (T-087): every setup section after setup, and a test for each.
  register(api, "/v1/deployment", deploymentRoutes);
  register(api, "/v1/resources", resourceRoutes);
  register(api, "/v1/ownership", ownershipRoutes);
  register(api, "/v1/provider-apps", providerAppRoutes);
  register(api, "/v1/mailboxes", mailboxRoutes);
  register(api, "/v1/domains", domainRoutes);
  // Booked meetings (CR-158): Cal.com and Calendly connections, and what they deliver.
  register(api, "/v1/booking-connections", bookingConnectionRoutes);
  register(api, BOOKING_WEBHOOK_PREFIX, bookingWebhookRoutes);
  register(api, GMAIL_PUSH_PREFIX, gmailWebhookRoutes);
  // Suppression and unsubscribe (T-029): the one-click link of every cold email.
  register(api, UNSUBSCRIBE_PATH, unsubscribeRoutes);
  // Unified inbox (T-034): threads, counts, search, saved views and live updates.
  register(api, "/v1/threads", threadRoutes);
  register(api, "/v1/search", searchRoutes);
  register(api, "/v1/saved-views", savedViewRoutes);
  register(api, LIVE_PATH, liveRoutes);
  // Approval and sending replies (T-036): read, edit, rewrite, approve, undo and discard drafts.
  register(api, "/v1/drafts", draftRoutes);
  // Agent drafting (T-088): start a reply draft in a thread that has none; it waits for approval.
  register(api, "/v1/threads", threadDraftRoutes);
  // Sequence engine (T-039): sequences, manual enrolment, and stopping an enrolment.
  register(api, "/v1/sequences", sequenceRoutes);
  register(api, "/v1/enrollments", enrollmentRoutes);
  // What waits to be sent, and when it should go (CR-202).
  register(api, "/v1/send-queue", sendQueueRoutes);
  // Everyone and where each stands (CR-204).
  register(api, "/v1/places", placeRoutes);
  // Sequence and mailbox screens (T-040): each mailbox's health, and resuming a bounce pause.
  register(api, "/v1/mailboxes", mailboxHealthRoutes);
  // Signatures, a test email to yourself and reading a mailbox now (CR-163).
  register(api, "/v1/mailboxes", mailboxToolRoutes);
  // Merge tags (CR-164): what {{sender_...}} says for each mailbox.
  register(api, "/v1/mailboxes", senderDetailsRoutes);
  register(api, "/v1/offers", offerRoutes); // With their versions and approved answers (T-043).
  register(api, "/v1/goals", goalRoutes); // What offers can be for (CR-255).
  register(api, "/v1/wins", winRoutes); // What came of them (CR-255).
  register(api, "/v1/personas", personaRoutes); // With their versions, personal or shared (T-044).
  // The shared template library (T-046): templates from BuildBase Collections, copied on start.
  register(api, "/v1/template-library", templateLibraryRoutes);
  // Prospect import (T-047): companies, CSV and domain-list imports.
  register(api, "/v1/companies", companyRoutes);
  register(api, "/v1/imports", importRoutes);
  register(api, "/v1/company-directory", companyDirectoryRoutes); // Find companies (CR-195).
  register(api, "/v1/attributes", attributeRoutes); // Attributes of companies, contacts, members (CR-127).
  register(api, "/v1/site-signals", ownSignalRoutes); // Signals a workspace defines (CR-180).
  // Tasks the workspace's agents do (CR-185): the list, the types and the agents at work.
  for (const [path, routes] of TASK_API) register(api, path, routes);
  // Fit scoring (T-049): the rejected list, a company's fit, and moving a rejected company back.
  register(api, "/v1/fit", fitRoutes);
  // Contact finding (T-050): a company's checked addresses.
  register(api, "/v1/contacts", contactRoutes);
  // Review queue and calibration (T-052): approve or reject angles, a persona's sample and proposals.
  register(api, "/v1/review", reviewRoutes);
  register(api, "/v1/email-groups", emailGroupRoutes);
  register(api, "/v1/auto-approval", autoApprovalRoutes); // The checklist for approving by itself (CR-241).
  // The calibration routes also research the rest of a persona's companies (CR-121).
  register(api, "/v1/personas", calibrationRoutes);
  // Campaigns and company ownership (T-053): campaigns, launch and pause, do-not-contact domains,
  // and stuck sends (Needs a look), which a person marks sent or failed.
  register(api, "/v1/campaigns", campaignRoutes);
  register(api, "/v1/sends", sendRoutes);
  // Results (T-054): rates by persona, angle, step, mailbox and model, and the threads behind them.
  register(api, "/v1/results", resultRoutes);
  // Tracking domains (T-057): custom hostnames on the instance's Cloudflare for SaaS zone.
  register(api, "/v1/tracking-domains", trackingDomainRoutes);
  // Link and open tracking (T-058): the campaign and step controls.
  register(api, "/v1/tracking", trackingRoutes);
  // Outgoing webhooks and public API keys (T-061): endpoints, delivery logs and replay; workspace keys.
  register(api, "/v1/webhook-endpoints", webhookEndpointRoutes);
  register(api, "/v1/api-keys", apiKeyRoutes);
  // MCP endpoint (T-063): BuildBase's agent stack at /mcp, its discovery documents, and the
  // agent token BuildBase asks for; the tools call this same app as the agent's person.
  register(api, MCP_PATH, mcpRoutes(api));
  register(api, WELL_KNOWN_PATH, agentDiscoveryRoutes(api));
  register(api, MCP_TOKEN_PREFIX, agentTokenRoutes);
  // Agent drafting (T-088): where agents connect, and whether they can sign in now.
  register(api, MCP_TOKEN_PREFIX, mcpConnectionRoutes(api));
  // Agent client and profile URL (CR-111): BuildBase's applicationProfileUrl, `GET /v1/mcp/me`.
  register(api, MCP_TOKEN_PREFIX, agentProfileRoutes);
  // Data rights (T-065): workspace exports, and deleting a person everywhere.
  register(api, "/v1/exports", exportRoutes);
  register(api, "/v1/people", peopleRoutes);
}
