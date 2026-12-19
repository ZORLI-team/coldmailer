/**
 * The HTTP route registry (docs/ARCHITECTURE.md, Extension points). A feature
 * plugs in with one line: `register(api, "/v1/<feature>", featureRoutes)`.
 * Every route names a permission or `public`; `register` refuses any other.
 */
import { googleOAuth } from "@ce/adapters/mail/gmail";
import { microsoftOAuth } from "@ce/adapters/mail/graph";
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
import { modelGatewaySection, modelRoutes, modelsSection } from "../../features/models/index.ts";
import { draftingSources, replyVoiceSection } from "../../features/drafting/index.ts";
import {
  companyRoutes,
  contactDirectory,
  contactSource,
  discoveryRoutes,
  discoverySection,
  importRoutes,
} from "../../features/import/index.ts";
import { contactFindingSection, contactRoutes } from "../../features/contacts/index.ts";
import { fitRoutes } from "../../features/fit/index.ts";
import { attributeRoutes } from "../../features/attributes/index.ts";
import { outreachDirectory } from "../../features/inbound/directory.ts";
import { notificationRoutes } from "../../features/notifications/http/index.ts";
import { offerRoutes, offerSource } from "../../features/offers/index.ts";
import { personaRoutes } from "../../features/personas/index.ts";
import { calibrationRoutes, reviewRoutes } from "../../features/review/index.ts";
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
import { crmRoutes, crmSection } from "../../features/crm/index.ts";
import { exportRoutes, peopleRoutes } from "../../features/data-rights/index.ts";
import { billingSection } from "../../platform/billing/index.ts";
import { templateLibraryRoutes } from "../../features/templates-library/index.ts";
import { personaAgentRoutes } from "../../agents/persona-builder/http/index.ts";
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
import { buildBaseWebhookRoutes } from "./webhooks/buildbase/index.ts";
import { GMAIL_PUSH_PREFIX, gmailWebhookRoutes } from "./webhooks/gmail/index.ts";
import {
  GRAPH_WEBHOOK_PREFIX,
  graphWebhookRoutes,
  rememberApiBaseMiddleware,
} from "./webhooks/graph/index.ts";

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
const google = googleOAuth((input, init) => fetch(input, init));
oauthConnectors.define("google", google.connector);
tokenRefreshers.define("google", google.refresher);
// Microsoft 365 (T-056): Microsoft's OAuth connects Microsoft mailboxes, and the coordinators refresh their tokens.
const microsoft = microsoftOAuth((input, init) => fetch(input, init));
oauthConnectors.define("microsoft", {
  authorizationUrl: (request) => microsoft.connector.authorizationUrl(request),
  exchangeCode: (request) => microsoft.connector.exchangeCode(request),
  revoke: () => microsoft.connector.revoke(),
});
tokenRefreshers.define("microsoft", microsoft.refresher);
// SMTP and IMAP (T-026): both servers are signed in to over Workers' TCP sockets before a mailbox is saved.
mailServerTesters.define(smtpImapTester((address, options) => connect(address, options)));
// Sending domains (T-028): the workspace's main domain, and the resolver the DNS checks ask.
settingsSections.define(sendingDomainsSection).define(dnsResolverSection);
// Send interface (T-030): sending values (pacing, first-email lint); reply voice (CR-139).
settingsSections.define(sendingSection).define(replyVoiceSection);
// AI model layer (T-032): the workspace's rules for members and spend cap, and the instance's AI Gateway.
settingsSections.define(modelsSection).define(modelGatewaySection);
// AI agents (CR-111): the BuildBase auth client agents sign in with; its secret is in the vault.
settingsSections.define(agentClientSection);
// Sequence engine (T-039; CR-123): send window, footer, pause all, and test mode (staging, instance).
for (const section of SEQUENCE_SETTINGS_SECTIONS) settingsSections.define(section);
// Campaigns (T-053): a reply in a campaign's thread is drafted from the offer that campaign sells.
draftingSources.define("offer", "campaigns", campaignOfferSource);
// Offers (T-043): reply drafts read the workspace's offer and its approved answers (CR-054).
draftingSources.define("offer", "offers", offerSource);
// Prospect import (T-047): imported people are known to the outreach filter and fill the contact
// layer of reply drafts (CR-050, CR-054); discovery providers are off until a workspace turns them on.
outreachDirectory.define(contactDirectory);
draftingSources.define("contact", "contacts", contactSource);
settingsSections.define(discoverySection);
// Contact finding (T-050): which addresses may be enrolled, and the finders and verifiers a workspace turned on.
settingsSections.define(contactFindingSection);
// Campaigns (T-053): do-not-contact domains and company claims guard every enrolment, imports skip
// those domains, mail from a claimed company is known, and a resource a campaign uses stays shared.
enrollmentGuards.define("campaigns", campaignGuard);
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
// Optional CRM sync (T-062): HubSpot is off until a workspace saves its own key and turns it on.
settingsSections.define(crmSection);
// Hosted mode (T-064): whether the instance bills its workspaces; self-host (the default) does not.
settingsSections.define(billingSection);

export function registerRoutes(api: Api): void {
  // Before setup, every route except setup and health answers 503 (T-013).
  api.use(setupGate(api));
  // Microsoft 365 (T-056): the OAuth callback remembers the API's address, which the Graph
  // subscription keeper gives Graph (before the mailbox routes, so it runs first).
  api.use("/v1/mailboxes/oauth/callback", rememberApiBaseMiddleware);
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
  register(api, GMAIL_PUSH_PREFIX, gmailWebhookRoutes);
  // Microsoft 365 (T-056): Graph's notifications and lifecycle events.
  register(api, GRAPH_WEBHOOK_PREFIX, graphWebhookRoutes);
  // Suppression and unsubscribe (T-029): the one-click link of every cold email.
  register(api, UNSUBSCRIBE_PATH, unsubscribeRoutes);
  // AI model layer (T-032): Settings: models.
  register(api, "/v1/models", modelRoutes);
  // Unified inbox (T-034): threads, counts, search, saved views and live updates.
  register(api, "/v1/threads", threadRoutes);
  register(api, "/v1/search", searchRoutes);
  register(api, "/v1/saved-views", savedViewRoutes);
  register(api, LIVE_PATH, liveRoutes);
  // Approval and sending replies (T-036): read, edit, rewrite, approve, undo and discard drafts.
  register(api, "/v1/drafts", draftRoutes);
  // Agent drafting (T-088): start a reply draft in a thread that has none; it waits for approval.
  register(api, "/v1/threads", threadDraftRoutes);
  // Notifications (T-038): the workspace's optional Slack incoming webhook.
  register(api, "/v1/notifications", notificationRoutes);
  // Sequence engine (T-039): sequences, manual enrolment, and stopping an enrolment.
  register(api, "/v1/sequences", sequenceRoutes);
  register(api, "/v1/enrollments", enrollmentRoutes);
  // Sequence and mailbox screens (T-040): each mailbox's health, and resuming a bounce pause.
  register(api, "/v1/mailboxes", mailboxHealthRoutes);
  // Offers (T-043): offers and their versions, approved answers, and the agent's draft.
  register(api, "/v1/offers", offerRoutes);
  // Personas (T-044): personas and their versions, personal or shared.
  register(api, "/v1/personas", personaRoutes);
  // The persona agent (T-045): a conversation per person and persona, and its draft.
  register(api, "/v1/personas", personaAgentRoutes);
  // The shared template library (T-046): templates from BuildBase Collections, copied on start.
  register(api, "/v1/template-library", templateLibraryRoutes);
  // Prospect import and discovery (T-047): companies, CSV and domain-list imports, discovery providers.
  register(api, "/v1/companies", companyRoutes);
  register(api, "/v1/imports", importRoutes);
  register(api, "/v1/discovery", discoveryRoutes);
  register(api, "/v1/attributes", attributeRoutes); // Attributes of companies, contacts, members (CR-127).
  // Fit scoring (T-049): the rejected list, a company's fit, and moving a rejected company back.
  register(api, "/v1/fit", fitRoutes);
  // Contact finding (T-050): finders and verifiers with the workspace's own key, and a company's checked addresses.
  register(api, "/v1/contacts", contactRoutes);
  // Review queue and calibration (T-052): approve or reject angles, a persona's sample and proposals.
  register(api, "/v1/review", reviewRoutes);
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
  // Optional CRM sync (T-062): the workspace's CRM keys and do-not-contact import.
  register(api, "/v1/crm", crmRoutes);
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
