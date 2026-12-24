/**
 * The skills made from a workspace's settings (CR-181), an extension point:
 * a skill plugs in with one entry here, and is listed, read and served in
 * every workspace.
 */
import { doTasksSkill } from "./do-tasks.ts";
import { researchCompaniesSkill } from "./research-companies.ts";
import type { WorkspaceSkill } from "./types.ts";

export const WORKSPACE_SKILLS: readonly WorkspaceSkill[] = Object.freeze([
  researchCompaniesSkill,
  doTasksSkill,
]);
