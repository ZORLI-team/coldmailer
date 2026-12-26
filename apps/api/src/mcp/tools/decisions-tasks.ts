/**
 * Agent decisions (CR-122) for tasks (CR-185). Doing tasks is one
 * hand-written tool, `do_tasks`, whose answers always say what to do next.
 * Seeing, adding and changing them, and their types, is one grouped tool,
 * `manage_tasks`. Judging a result, resuming paused work and lowering what
 * a type asks a person to approve stay a person's: an agent never decides
 * on agents' work.
 */
import { APP_ROUTES } from "@ce/core/app-routes";
import {
  action,
  link,
  read,
  tool,
  WHY,
  write,
  type AgentDecision,
  type ToolArgs,
} from "./decision-kinds.ts";

const SCREEN = APP_ROUTES.tasks;
const ONE = `${APP_ROUTES.tasks}?task={taskId}`;
export const TASKS = {
  name: "manage_tasks",
  title:
    "See, add and change tasks for agents, the types of task, the rules that add tasks, the agents at work, and the first emails people approve in groups. To do tasks yourself, use do_tasks",
};
const reads = (name: string) => read({ group: action(TASKS, name) });

function bodyOf(args: ToolArgs): Readonly<Record<string, unknown>> {
  const body = args["body"];
  return typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
}

/** Pausing is safe for an agent to do when asked; letting agents work again is a person's. */
export function resumesAgents(args: ToolArgs): string | undefined {
  return bodyOf(args)["paused"] === true ? undefined : "Letting paused agents work again";
}

/** An agent may make a type stricter, never have its results skip a person. */
export function loosensApproval(args: ToolArgs): string | undefined {
  const { approval } = bodyOf(args);
  return approval === undefined || approval === "always"
    ? undefined
    : "Deciding which results a person approves";
}

export const TASK_DECISIONS: Readonly<Record<string, AgentDecision>> = Object.freeze({
  takeNextTask: tool("write", "do_tasks"),
  sendTaskResult: tool("write", "do_tasks"),
  holdTask: tool("write", "do_tasks"),
  giveBackTask: tool("write", "do_tasks"),
  listTasks: reads("list"),
  countTasks: reads("count"),
  getTask: reads("get"),
  createTask: write(SCREEN, { group: action(TASKS, "add") }),
  editTask: write(ONE, { group: action(TASKS, "edit") }),
  decideTask: link(SCREEN, WHY.judges),
  finishTask: link(SCREEN, WHY.judges),
  listTaskTypes: reads("types"),
  createTaskType: write(SCREEN, {
    group: action(TASKS, "add_type"),
    needsPerson: loosensApproval,
  }),
  changeTaskType: write(SCREEN, {
    group: action(TASKS, "change_type"),
    needsPerson: loosensApproval,
  }),
  listTaskTypeVersions: reads("type_versions"),
  // It only asks for a suggestion, which a person accepts or not.
  improveTaskType: write(SCREEN, { group: action(TASKS, "improve_type") }),
  listTaskRules: reads("rules"),
  createTaskRule: write(SCREEN, { group: action(TASKS, "add_rule") }),
  changeTaskRule: write(SCREEN, { group: action(TASKS, "change_rule") }),
  listTaskAgents: reads("agents"),
  pauseTaskAgents: write(SCREEN, { group: action(TASKS, "pause"), needsPerson: resumesAgents }),
  limitTaskAgent: link(SCREEN, WHY.judges),
});
