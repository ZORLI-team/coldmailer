/** Whether this browser shows the tasks as a list or a board (CR-206): the last choice made in it. */
import type { TasksView } from "./search-params.ts";

const KEY = "ce-tasks-view";

export function keptView(): TasksView {
  try {
    return window.localStorage.getItem(KEY) === "board" ? "board" : "list";
  } catch {
    return "list";
  }
}

export function keepView(view: TasksView): void {
  try {
    window.localStorage.setItem(KEY, view);
  } catch {
    // Storage can be off (a private window); the address still holds the view.
  }
}
