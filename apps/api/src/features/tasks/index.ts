/** Tasks a workspace's agents do (CR-185): types as data, a shared list, holds, handover and approval. */
import type { ApiRoute } from "../../http/registry.ts";
import { personRoutes } from "./http/task-routes.ts";
import { workRoutes } from "./http/work-routes.ts";

export { setTasksClock } from "./http/context.ts";
export { taskAgentRoutes } from "./http/agent-routes.ts";
export { taskTypeRoutes } from "./http/type-routes.ts";
export { wakeTasks } from "./work/wake.ts";
/** The fixed paths (`/next`, `/summary`) come before `/{taskId}`. */
export const taskRoutes: readonly ApiRoute[] = [...workRoutes, ...personRoutes];
