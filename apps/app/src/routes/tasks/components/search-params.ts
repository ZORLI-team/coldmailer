/**
 * What the Tasks screen keeps in its address (CR-185): the tab, group, type,
 * page and the open task. The router reads an address before the screen is
 * loaded, so only types are imported here: anything else would join the
 * JavaScript every visit starts with.
 */
import type { Schemas } from "@ce/client";

export type TaskGroup = Schemas.Task["group"];
export const TASK_GROUPS: readonly TaskGroup[] = ["needs_you", "in_progress", "waiting", "done"];

/** The tasks as a list of one group, or every group beside the others (CR-206). */
export type TasksView = "list" | "board";

export type TasksTab = "list" | "agents";

export interface TasksSearch {
  readonly tab?: TasksTab | undefined;
  readonly view?: TasksView | undefined;
  readonly group?: TaskGroup | undefined;
  readonly type?: string | undefined;
  readonly page?: number | undefined;
  /** The task open beside the list; a link to it is what agents hand to people. */
  readonly task?: string | undefined;
}

const text = (value: unknown, prefix: string): string | undefined =>
  typeof value === "string" && value.startsWith(prefix) ? value : undefined;

/** Reads the address; anything that is not one of ours is left out. */
export function parseTasksSearch(search: Record<string, unknown>): TasksSearch {
  const page = Number(search["page"]);
  return {
    tab: search["tab"] === "agents" ? "agents" : undefined,
    view: search["view"] === "board" || search["view"] === "list" ? search["view"] : undefined,
    group: TASK_GROUPS.find((group) => group === search["group"]),
    type: text(search["type"], "tty_"),
    page: Number.isInteger(page) && page > 1 ? page : undefined,
    task: text(search["task"], "tsk_"),
  };
}
