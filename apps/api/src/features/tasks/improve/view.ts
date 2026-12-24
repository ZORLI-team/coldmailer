/** A suggested change to a task type as the person who decides on it sees it (CR-185): before, after, and the tasks behind it. */
import { suggestedContent, wantsChange } from "@ce/core/tasks";
import { and, eq, inJsonList, taskTypes, taskTypeVersions, tasks } from "@ce/db";
import { visibleTo } from "../change.ts";
import type { TaskContext, TaskRow, TaskViewer } from "../context.ts";
import { contentOf } from "../types/store.ts";

/** Null for any other task, and until an agent suggests a change. */
export async function suggestionOf(
  { repository }: Pick<TaskContext, "repository">,
  viewer: TaskViewer,
  { aboutTypeId, answers }: TaskRow,
) {
  const version = answers["version"]?.value;
  if (aboutTypeId === null || !wantsChange(answers) || typeof version !== "number") return null;
  const named = answers["cases"]?.value;
  const [[type], [base], cases] = await Promise.all([
    repository.select(taskTypes, { where: eq(taskTypes.id, aboutTypeId), limit: 1 }),
    repository.select(taskTypeVersions, {
      where: and(eq(taskTypeVersions.typeId, aboutTypeId), eq(taskTypeVersions.version, version)),
      limit: 1,
    }),
    repository.select(tasks, {
      where: and(
        inJsonList(tasks.id, Array.isArray(named) ? named.map(String) : []),
        visibleTo(viewer),
      ),
    }),
  ]);
  if (type === undefined || base === undefined) return null;
  const before = contentOf(base);
  const suggested = suggestedContent(before, answers);
  if (!("content" in suggested)) return null;
  const { content: after } = suggested;
  return {
    typeId: aboutTypeId,
    typeName: before.name,
    version,
    /** The type's version now: a suggestion for an older one cannot be accepted. */
    versionNow: type.version,
    guide: before.guide === after.guide ? null : { before: before.guide, after: after.guide },
    fields: after.fields.flatMap((field) => {
      const was = before.fields.find(({ name }) => name === field.name) ?? null;
      return JSON.stringify(was) === JSON.stringify(field) ? [] : [{ before: was, after: field }];
    }),
    cases: cases.map(({ id, title, status }) => ({ id, title, status })),
  };
}
