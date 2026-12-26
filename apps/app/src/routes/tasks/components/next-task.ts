/** The task to decide on after the open one (CR-237): the next that needs a person, or none. */
import { after } from "../../../lib/after.ts";
import { useTaskPages, type Task } from "../queries.ts";

export function useNextTask(task: Task, typeId: string | undefined): string | null {
  const waits = task.group === "needs_you";
  const { items } = useTaskPages("needs_you", typeId, waits);
  if (!waits) return null;
  return after(items, ({ id }) => id === task.id)?.id ?? null;
}
