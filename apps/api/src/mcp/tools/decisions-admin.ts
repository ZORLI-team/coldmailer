/**
 * Agent decisions (CR-122) for what stays with people: instance and
 * deployment admin, setup, sign-in, outside services' webhooks, MCP's own
 * routes, data rights, and the workspace admin screens that hold secrets
 * (provider apps, tracking domains, webhooks, API keys, CRM keys).
 */
import { link, never, read, WHY, type AgentDecision } from "./decision-kinds.ts";

const DEVELOPERS = "/settings/developers";
const PROVIDER_APPS = "/settings/provider-apps";
const TRACKING_DOMAINS = "/settings/tracking-domains";
const CRM = "/settings/crm";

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
  receiveGraphNotification: never(WHY.inbound),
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
  // Members' items (T-016).
  listPendingTransfers: never(WHY.admin),
  transferItems: never(WHY.admin),
  // Data rights (T-065).
  requestExport: never(WHY.data),
  getExport: never(WHY.data),
  downloadExport: never(WHY.data),
  deletePerson: never(WHY.data),
  // Provider apps (T-024): their app secrets are typed in the app.
  listProviderApps: read(),
  addProviderApp: link(PROVIDER_APPS, WHY.secret),
  updateProviderApp: link(PROVIDER_APPS, WHY.secret),
  // Tracking domains (T-057).
  listTrackingDomains: read(),
  addTrackingDomain: link(TRACKING_DOMAINS, WHY.admin),
  updateTrackingDomain: link(TRACKING_DOMAINS, WHY.admin),
  removeTrackingDomain: link(TRACKING_DOMAINS, WHY.admin),
  checkTrackingDomain: link(TRACKING_DOMAINS, WHY.admin),
  // Outgoing webhooks and API keys (T-061): signing secrets and keys.
  listWebhookEndpoints: link(DEVELOPERS, WHY.secret),
  addWebhookEndpoint: link(DEVELOPERS, WHY.secret),
  updateWebhookEndpoint: link(DEVELOPERS, WHY.secret),
  removeWebhookEndpoint: link(DEVELOPERS, WHY.secret),
  testWebhookEndpoint: link(DEVELOPERS, WHY.secret),
  listWebhookDeliveries: link(DEVELOPERS, WHY.secret),
  replayWebhookDelivery: link(DEVELOPERS, WHY.secret),
  listApiKeys: link(DEVELOPERS, WHY.secret),
  createApiKey: link(DEVELOPERS, WHY.secret),
  revokeApiKey: link(DEVELOPERS, WHY.secret),
  // CRM keys (T-062).
  saveCrmKey: link(CRM, WHY.secret),
  removeCrmKey: link(CRM, WHY.secret),
});
