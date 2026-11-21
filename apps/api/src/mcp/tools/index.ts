/**
 * The MCP tool registry (docs/ARCHITECTURE.md, Extension points): the
 * outreach tools an agent gets beside BuildBase's read-only built-ins
 * (AC-F049-2). A tool plugs in with one `defineOutreachTool(...)` entry
 * here. None approves, undoes or sends a reply (AC-F049-3).
 */
import type { AgentTool } from "../../platform/buildbase/index.ts";
import {
  createReplyDraftTool,
  getThreadDraftTool,
  listWaitingDraftsTool,
  queueReplyTool,
  rewriteDraftTool,
} from "./drafts.ts";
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
]);

export { defineOutreachTool, untrusted, workspaceField, type ToolAccess } from "./define.ts";
export { WORKSPACE_AUTONOMY } from "./drafts.ts";
