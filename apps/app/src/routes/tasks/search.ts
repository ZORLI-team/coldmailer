/** What the Tasks screen keeps in its address (CR-185): the tab, group, type, page and the open task. */
import { TASK_GROUPS, type TaskGroup } from "./queries.ts";

export type TasksTab = "list" | "agents";

export interface TasksSearch {
  readonly tab?: TasksTab | undefined;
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
    group: TASK_GROUPS.find((group) => group === search["group"]),
    type: text(search["type"], "tty_"),
    page: Number.isInteger(page) && page > 1 ? page : undefined,
    task: text(search["task"], "tsk_"),
  };
}
