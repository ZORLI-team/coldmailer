/**
 * What an agent may do with each API route (CR-122): one decision per
 * route, keyed by its operationId, kept apart from the routes so the whole
 * agent surface is read and reviewed in one place, and the feature modules
 * stay as they are. A guarding test fails when a registered route has no
 * decision, or a decision names no route (`route-tools.test.ts`). The kinds
 * are in `decision-kinds.ts`.
 */
import type { AgentDecision } from "./decision-kinds.ts";
import { ACCOUNT_DECISIONS } from "./decisions-accounts.ts";
import { ADMIN_DECISIONS } from "./decisions-admin.ts";
import { ATTRIBUTE_DECISIONS } from "./decisions-attributes.ts";
import { GOAL_DECISIONS } from "./decisions-goals.ts";
import { OUTREACH_DECISIONS } from "./decisions-outreach.ts";
import { SITE_SIGNAL_DECISIONS } from "./decisions-site-signals.ts";
import { TASK_DECISIONS } from "./decisions-tasks.ts";
import { WORKSPACE_DECISIONS } from "./decisions-workspace.ts";

export const AGENT_DECISIONS: Readonly<Record<string, AgentDecision>> = Object.freeze({
  ...WORKSPACE_DECISIONS,
  ...OUTREACH_DECISIONS,
  ...ACCOUNT_DECISIONS,
  ...ATTRIBUTE_DECISIONS,
  ...GOAL_DECISIONS,
  ...SITE_SIGNAL_DECISIONS,
  ...TASK_DECISIONS,
  ...ADMIN_DECISIONS,
});
