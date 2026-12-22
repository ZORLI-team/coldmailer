/**
 * Agent decisions (CR-122) for what stays with people: instance and
 * deployment admin, setup, sign-in, outside services' webhooks, MCP's own
 * routes, data rights, and the workspace admin screens that hold secrets
 * (provider apps, webhooks, API keys). Tracking domains are an
 * agent's to manage (CR-125): Cloudflare's token is the instance's.
 */
import { action, link, never, read, write, WHY, type AgentDecision } from "./decision-kinds.ts";

const BOOKING = "/settings/booking";
const DEVELOPERS = "/settings/developers";
const PROVIDER_APPS = "/settings/provider-apps";
const TRACKING_DOMAINS = "/settings/tracking-domains";
const TRACKING = {
  name: "manage_tracking_domain",
  title: "Add, change, check or remove a tracking domain",
};

export const ADMIN_DECISIONS: Readonly<Record<string, AgentDecision>> = Object.freeze({
  // The instance (T-003, T-013, T-087).
  getHealth: never(WHY.instance),
  getConfig: never(WHY.instance),
  getOpenApiDocument: never(WHY.instance),
  getInstanceSetting: never(WHY.instance),
  updateInstanceSetting: never(WHY.instance),
  getDeployment: never(WHY.instance),
  runDeploymentCheck: never(WHY.instance),
  saveDeploymentBuildBase: never(WHY.instance),
  saveDeploymentAgentClient: never(WHY.instance),
  removeDeploymentAgentClient: never(WHY.instance),
  backfillProvisioning: never(WHY.instance),
  saveBuildBaseWebhookSecret: never(WHY.instance),
  listInstanceProviderApps: never(WHY.instance),
  addInstanceProviderApp: never(WHY.instance),
  updateInstanceProviderApp: never(WHY.instance),
  saveInstanceModelProfile: never(WHY.instance),
  removeInstanceModelProfile: never(WHY.instance),
  saveInstanceModelProviderKey: never(WHY.instance),
  forgetInstanceModelProviderKey: never(WHY.instance),
  getTrackingDomainsSetup: never(WHY.instance),
  saveTrackingDomainsSetup: never(WHY.instance),
  forgetTrackingDomainsSetup: never(WHY.instance),
  // First-run setup and sign-in.
  getSetupStatus: never(WHY.setup),
  verifySetup: never(WHY.setup),
  saveSetupBuildBase: never(WHY.setup),
  saveSetupAppOrigins: never(WHY.setup),
  verifySignIn: never(WHY.auth),
  readSession: never(WHY.auth),
  readAccess: never(WHY.auth),
  signOut: never(WHY.auth),
  // Outside services call these.
  receiveBuildBaseWebhook: never(WHY.inbound),
  receiveGmailPush: never(WHY.inbound),
  receiveBooking: never(WHY.inbound),
  showUnsubscribePage: never(WHY.inbound),
  unsubscribe: never(WHY.inbound),
  // MCP's own routes (T-063, CR-111).
  mcppost: never(WHY.mcp),
  mcpget: never(WHY.mcp),
  mcpdelete: never(WHY.mcp),
  mcpgetServerCard: never(WHY.mcp),
  agentDiscovery: never(WHY.mcp),
  mintAgentToken: never(WHY.mcp),
  agentProfile: never(WHY.mcp),
  revokeAgentGrant: never(WHY.mcp),
  getAgentConnection: never(WHY.mcp),
  // Members' items (T-016): moving them needs a fresh sign-in, with no app screen yet.
  listPendingTransfers: read(),
  transferItems: never(WHY.fresh),
  // Data rights (T-065): an export needs a fresh sign-in; erasing a person is irreversible.
  requestExport: never(WHY.data),
  getExport: never(WHY.data),
  listExports: never(WHY.data),
  downloadExport: never(WHY.data),
  deletePerson: never(WHY.data),
  // Provider apps (T-024): their app secrets are typed in the app.
  listProviderApps: read(),
  addProviderApp: link(PROVIDER_APPS, WHY.secret),
  updateProviderApp: link(PROVIDER_APPS, WHY.secret),
  // Tracking domains (T-057).
  listTrackingDomains: read(),
  addTrackingDomain: write(TRACKING_DOMAINS, { group: action(TRACKING, "add"), openWorld: true }),
  updateTrackingDomain: write(TRACKING_DOMAINS, { group: action(TRACKING, "update") }),
  removeTrackingDomain: write(TRACKING_DOMAINS, {
    group: action(TRACKING, "remove"),
    openWorld: true,
    destructive: true,
  }),
  checkTrackingDomain: write(TRACKING_DOMAINS, {
    group: action(TRACKING, "check"),
    openWorld: true,
  }),
  // Cal.com and Calendly (CR-158): a secret or a token goes between two screens.
  listBookingConnections: read(),
  addBookingConnection: link(BOOKING, WHY.secret),
  removeBookingConnection: link(BOOKING, WHY.keys),
  // Outgoing webhooks and API keys (T-061): signing secrets and keys.
  listWebhookEndpoints: link(DEVELOPERS, WHY.keys),
  addWebhookEndpoint: link(DEVELOPERS, WHY.keys),
  updateWebhookEndpoint: link(DEVELOPERS, WHY.keys),
  removeWebhookEndpoint: link(DEVELOPERS, WHY.keys),
  testWebhookEndpoint: link(DEVELOPERS, WHY.keys),
  listWebhookDeliveries: link(DEVELOPERS, WHY.keys),
  replayWebhookDelivery: link(DEVELOPERS, WHY.keys),
  listApiKeys: link(DEVELOPERS, WHY.keys),
  createApiKey: link(DEVELOPERS, WHY.secret),
  revokeApiKey: link(DEVELOPERS, WHY.keys),
});
