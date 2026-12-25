/** Tasks a workspace's agents do (CR-185): types and rules as data, a shared list, holds, handover and approval. */
import type { ApiRoute } from "../../http/registry.ts";
import { taskAgentRoutes } from "./http/agent-routes.ts";
import { improveRoutes } from "./http/improve-routes.ts";
import { taskRuleRoutes } from "./http/rule-routes.ts";
import { personRoutes } from "./http/task-routes.ts";
import { taskTypeRoutes } from "./http/type-routes.ts";
import { workRoutes } from "./http/work-routes.ts";

export { setTasksClock } from "./http/context.ts";
export { unattendedJob } from "./work/unattended.ts";
export { wakeTasks } from "./work/wake.ts";

/** The routes with the path each group is under; the fixed paths of tasks (`/next`) come before `/{taskId}`. */
export const TASK_API: readonly (readonly [path: string, routes: readonly ApiRoute[]])[] = [
  ["/v1/tasks", [...workRoutes, ...personRoutes]],
  ["/v1/task-types", [...taskTypeRoutes, ...improveRoutes]],
  ["/v1/task-rules", taskRuleRoutes],
  ["/v1/task-agents", taskAgentRoutes],
];
