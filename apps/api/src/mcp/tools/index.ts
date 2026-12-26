/**
 * The MCP tool registry (docs/ARCHITECTURE.md, Extension points): the
 * outreach tools an agent gets beside BuildBase's read-only built-ins
 * (AC-F049-2). A tool plugs in with one `defineOutreachTool(...)` entry
 * here. None approves or sends a reply (AC-F049-3); none launches or
 * resumes a campaign, approves a reviewed contact or takes a mailbox password
 * (T-089, CR-112): for those a link-only tool answers the app's screen.
 * Every other route an agent may use gets a route tool built from its own
 * schemas (`route-tools.ts`, CR-122), by the decision `decisions.ts` gives
 * it; a route a tool here covers names that tool instead.
 */
import { z } from "zod";
import type { Api } from "../../http/types.ts";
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
  findCompaniesTool,
  getCompanyTool,
  importCompaniesTool,
  listCompaniesTool,
  listImportsTool,
  previewImportTool,
} from "./companies.ts";
import { addSendingDomainTool, checkSendingDomainTool, listSendingDomainsTool } from "./domains.ts";
import { describeFields } from "./field-descriptions.ts";
import { getHandoffLinkTool } from "./handoff.ts";
import {
  getMailboxConnectOptionsTool,
  getMailboxHealthTool,
  getSmtpConnectLinkTool,
  startMailboxConnectionTool,
} from "./mailboxes.ts";
import { createOfferTool, getOfferTool, listOffersTool, updateOfferTool } from "./offers.ts";
import {
  createPersonaTool,
  getPersonaTool,
  listPersonasTool,
  listPersonaTemplatesTool,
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
import { getResearchGuideTool } from "./skills.ts";
import { routeTools } from "./route-tools.ts";
import { showNeedsYouTool } from "./needs-you.ts";
import { doTasksTool } from "./tasks.ts";
import { getOutreachStatusTool } from "./status.ts";
import { getThreadTool, listThreadsTool, searchThreadsTool } from "./threads.ts";
import { getInboxCountsTool, listMailboxesTool, listReviewQueueTool } from "./workspace.ts";

export const OUTREACH_TOOLS: readonly AgentTool[] = Object.freeze([
  // CR-150: one read of where the workspace stands, for an agent to start from.
  getOutreachStatusTool,
  // CR-159: what waits for a person, as a card in Claude and ChatGPT.
  showNeedsYouTool,
  // CR-185: work on the workspace's tasks; every answer says what to do next.
  doTasksTool,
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
  listPersonasTool,
  getPersonaTool,
  createPersonaTool,
  updatePersonaTool,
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
  // CR-195: the built-in company list.
  findCompaniesTool,
  // CR-121: research the rest of the companies for a persona (credits in hosted mode).
  getPersonaResearchTool,
  researchCompaniesTool,
  // CR-181: the research skill, for agents whose app cannot load skills.
  getResearchGuideTool,
  listCampaignsTool,
  getCampaignTool,
  createCampaignTool,
  updateCampaignTool,
  pauseCampaignTool,
  archiveCampaignTool,
  getResultsTool,
  getHandoffLinkTool,
]);

/** `/mcp?tools=tasks`: a short list for agents that only do tasks (CR-189). */
export const TASKS_ONLY = "tasks";
/** What such an agent needs; some AI apps take far fewer tools than there are. */
export const TASK_WORK_TOOLS: ReadonlySet<string> = new Set([
  "do_tasks",
  "manage_tasks",
  "get_outreach_status",
  "get_research_guide",
  "find_companies",
  "import_companies",
  "research_companies",
  "get_company",
  "get_handoff_link",
  // What the research guide tells an agent to use, step by step (CR-224).
  "show_needs_you",
  "list_offers",
  "get_offer",
  "create_offer",
  "list_personas",
  "get_persona",
  "create_persona",
  "list_companies",
  "get_company_fit",
  "list_do_not_contact",
  "preview_import",
]);

/** Every tool an agent gets: the hand-written ones, then the route tools of `api` (CR-122). */
export function agentToolsOf(api: Api): AgentTool[] {
  for (const { inputSchema } of OUTREACH_TOOLS)
    if (inputSchema instanceof z.ZodType) describeFields(inputSchema);
  return [...OUTREACH_TOOLS, ...routeTools(api)];
}

export { defineOutreachTool, untrusted, workspaceField, type ToolAccess } from "./define.ts";
export { AGENT_DECISIONS } from "./decisions.ts";
export { routeTools, routeToolsOf, snakeCase } from "./route-tools.ts";
export { WORKSPACE_AUTONOMY } from "./drafts.ts";
