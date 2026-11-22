/**
 * The MCP tool registry (docs/ARCHITECTURE.md, Extension points): the
 * outreach tools an agent gets beside BuildBase's read-only built-ins
 * (AC-F049-2). A tool plugs in with one `defineOutreachTool(...)` entry
 * here. None approves, undoes or sends a reply (AC-F049-3); none launches or
 * resumes a campaign, approves a reviewed contact or takes a mailbox password
 * (T-089, CR-112): for those a link-only tool answers the app's screen.
 */
import type { AgentTool } from "../../platform/buildbase/index.ts";
import {
  createReplyDraftTool,
  getThreadDraftTool,
  listWaitingDraftsTool,
  queueReplyTool,
  rewriteDraftTool,
} from "./drafts.ts";
import {
  archiveCampaignTool,
  createCampaignTool,
  getCampaignTool,
  getResultsTool,
  listCampaignsTool,
  pauseCampaignTool,
  updateCampaignTool,
} from "./campaigns.ts";
import {
  getCompanyTool,
  importCompaniesTool,
  listCompaniesTool,
  listDiscoveryProvidersTool,
  listImportsTool,
  previewImportTool,
  searchDiscoveryTool,
} from "./companies.ts";
import { addSendingDomainTool, checkSendingDomainTool, listSendingDomainsTool } from "./domains.ts";
import { getHandoffLinkTool } from "./handoff.ts";
import {
  getMailboxConnectOptionsTool,
  getMailboxHealthTool,
  getSmtpConnectLinkTool,
  startMailboxConnectionTool,
} from "./mailboxes.ts";
import {
  createOfferTool,
  draftOfferFromUrlTool,
  getOfferTool,
  listOffersTool,
  updateOfferTool,
} from "./offers.ts";
import {
  createPersonaTool,
  getPersonaBuilderTool,
  getPersonaTool,
  listPersonasTool,
  listPersonaTemplatesTool,
  messagePersonaBuilderTool,
  startPersonaFromTemplateTool,
  updatePersonaTool,
} from "./personas.ts";
import {
  createSequenceTool,
  getSequenceTool,
  listSequencesTool,
  listSequenceTemplatesTool,
  startSequenceFromTemplateTool,
  updateSequenceTool,
} from "./sequences.ts";
import { getPersonaResearchTool, researchCompaniesTool } from "./research.ts";
import { getThreadTool, listThreadsTool, searchThreadsTool } from "./threads.ts";
import { getInboxCountsTool, listMailboxesTool, listReviewQueueTool } from "./workspace.ts";

export const OUTREACH_TOOLS: readonly AgentTool[] = Object.freeze([
  listThreadsTool,
  searchThreadsTool,
  getThreadTool,
  getThreadDraftTool,
  listWaitingDraftsTool,
  rewriteDraftTool,
  queueReplyTool,
  // T-088: a draft where there is none, and the workspace at a glance.
  createReplyDraftTool,
  listMailboxesTool,
  getInboxCountsTool,
  listReviewQueueTool,
  // T-089: set up and run outreach; what starts email is a person's click (CR-112).
  getMailboxConnectOptionsTool,
  startMailboxConnectionTool,
  getSmtpConnectLinkTool,
  getMailboxHealthTool,
  listSendingDomainsTool,
  addSendingDomainTool,
  checkSendingDomainTool,
  listOffersTool,
  getOfferTool,
  createOfferTool,
  updateOfferTool,
  draftOfferFromUrlTool,
  listPersonasTool,
  getPersonaTool,
  createPersonaTool,
  updatePersonaTool,
  getPersonaBuilderTool,
  messagePersonaBuilderTool,
  listPersonaTemplatesTool,
  startPersonaFromTemplateTool,
  listSequencesTool,
  getSequenceTool,
  createSequenceTool,
  updateSequenceTool,
  listSequenceTemplatesTool,
  startSequenceFromTemplateTool,
  listCompaniesTool,
  getCompanyTool,
  listImportsTool,
  previewImportTool,
  importCompaniesTool,
  listDiscoveryProvidersTool,
  searchDiscoveryTool,
  // CR-121: research the rest of the companies for a persona (credits in hosted mode).
  getPersonaResearchTool,
  researchCompaniesTool,
  listCampaignsTool,
  getCampaignTool,
  createCampaignTool,
  updateCampaignTool,
  pauseCampaignTool,
  archiveCampaignTool,
  getResultsTool,
  getHandoffLinkTool,
]);

export { defineOutreachTool, untrusted, workspaceField, type ToolAccess } from "./define.ts";
export { WORKSPACE_AUTONOMY } from "./drafts.ts";
