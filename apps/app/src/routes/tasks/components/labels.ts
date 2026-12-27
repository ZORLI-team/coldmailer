/** How a task reads (CR-185): its chip, and in one sentence why it stands where it does. */
import type { Ages } from "../../../lib/ages.ts";
import type { Task, useTaskCounts } from "../queries.ts";
import { tkw, type TasksWord } from "./messages.ts";
import type { TaskGroup } from "./search-params.ts";

type Tone = "neutral" | "positive" | "accent" | "waiting" | "caution" | "critical";

const CHIP: Readonly<Record<Task["status"], { label: TasksWord; tone: Tone }>> = {
  open: { label: "status.open", tone: "neutral" },
  taken: { label: "status.taken", tone: "accent" },
  blocked: { label: "status.blocked", tone: "caution" },
  review: { label: "status.review", tone: "waiting" },
  done: { label: "status.done", tone: "positive" },
  failed: { label: "status.failed", tone: "critical" },
  cancelled: { label: "status.cancelled", tone: "neutral" },
};

const FAILED: readonly Task["status"][] = ["failed", "cancelled"];
const ENDED: readonly Task["status"][] = ["done", ...FAILED];

export const statusLabel = (status: Task["status"]): TasksWord => CHIP[status].label;

export function chipOf(task: Task): { label: TasksWord; tone: Tone } {
  if (task.blockedReason === "person") return { label: "status.person", tone: "neutral" };
  if (task.blockedReason === "suggested") return { label: "status.suggested", tone: "waiting" };
  if (task.skipped !== null) return { label: "status.skipped", tone: "neutral" };
  // Waiting its turn is not a problem.
  const waits = task.blockedReason === "waits_for_task" || task.blockedReason === "not_yet";
  return CHIP[waits ? "open" : task.status];
}

export type PersonName = (id: string | null) => string;

export const agentOf = (task: Pick<Task, "agent">): string => task.agent?.name ?? tkw("anAgent");

function whyBlocked(task: Task, nameOf: PersonName, { moment }: Ages): string {
  const agent = agentOf(task);
  switch (task.blockedReason) {
    case "info_missing":
      return task.agentNote === null
        ? tkw("why.info_missing", { agent })
        : tkw("why.info_missingNote", { agent, note: task.agentNote });
    case "paid_unfinished":
      return tkw("why.paid_unfinished", { agent });
    case "person":
      return tkw("why.person", { person: nameOf(task.userId) });
    case "suggested":
      return tkw("why.suggested");
    case "not_yet":
      return task.retryAt === null
        ? tkw("why.not_yetSoon")
        : tkw("why.not_yet", { time: moment(task.retryAt) });
    case "service_down":
      return task.retryAt === null
        ? tkw("why.service_downSoon")
        : tkw("why.service_down", { time: moment(task.retryAt) });
    case "waits_for_task": {
      const open = task.waitsFor.filter(({ status }) => !ENDED.includes(status));
      const tasks = open.map(({ title }) => title).join(", ");
      if (tasks === "") return tkw("why.waits_soon");
      return task.retryAt === null
        ? tkw("why.waits", { tasks })
        : tkw("why.waitsUntil", { tasks, time: moment(task.retryAt) });
    }
    case "awaited_failed":
      return tkw("why.awaited_failed", {
        tasks: task.waitsFor
          .filter(({ status }) => FAILED.includes(status))
          .map(({ title }) => title)
          .join(", "),
      });
    case "attempts_used":
    case null:
      return tkw("why.attempts_used");
  }
}

/** Why the task stands in its group, in one sentence. */
export function whyOf(task: Task, nameOf: PersonName, ages: Ages): string {
  const agent = agentOf(task);
  switch (task.status) {
    case "open":
      return task.tools.length === 0
        ? tkw("why.open")
        : tkw("why.openTools", { tools: task.tools.join(", ") });
    case "taken":
      return tkw("why.taken", { agent });
    case "blocked":
      return whyBlocked(task, nameOf, ages);
    case "review":
      return tkw(task.forProspect ? "why.reviewProspect" : "why.review", { agent });
    case "done":
      if (task.skipped !== null) return tkw("why.skipped", { agent, why: task.skipped });
      return tkw("why.done", { who: task.agent?.name ?? nameOf(task.userId) });
    case "failed":
      return tkw("why.failed");
    case "cancelled":
      return tkw("why.cancelled");
  }
}

/** Its kind, then what matters where it stands: how pressing it is, or when it last changed. */
export function metaOf(task: Task, { moment }: Ages): string {
  const parts = [task.type.name];
  if (task.group === "waiting" || task.group === "in_progress") {
    if (task.priority !== "normal") parts.push(tkw(`priority.${task.priority}`));
    if (task.dueAt !== null) parts.push(tkw("due", { time: moment(task.dueAt) }));
  } else parts.push(moment(task.finishedAt ?? task.updatedAt));
  return parts.join(", ");
}

export const isOverdue = (task: Task): boolean =>
  task.group !== "done" && task.dueAt !== null && task.dueAt < Date.now();

/** How many tasks a group holds; undefined until the counts are read. */
export function countOf(
  counts: ReturnType<typeof useTaskCounts>["data"],
  group: TaskGroup,
): number | undefined {
  const of: Readonly<Record<TaskGroup, number | undefined>> = {
    needs_you: counts?.needsYou,
    in_progress: counts?.inProgress,
    waiting: counts?.waiting,
    done: counts?.done,
  };
  return of[group];
}
