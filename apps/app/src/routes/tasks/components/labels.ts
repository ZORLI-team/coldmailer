/** How a task reads (CR-185): its chip, and in one sentence why it stands where it does. */
import { formatMoment } from "../../../lib/format.ts";
import type { Task } from "../queries.ts";
import { tkw, type TasksWord } from "./messages.ts";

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

export function chipOf(task: Task): { label: TasksWord; tone: Tone } {
  return task.blockedReason === "person"
    ? { label: "status.person", tone: "neutral" }
    : CHIP[task.status];
}

export type PersonName = (id: string | null) => string;

export const agentOf = (task: Pick<Task, "agent">): string => task.agent?.name ?? tkw("anAgent");

function whyBlocked(task: Task, nameOf: PersonName): string {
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
    case "service_down":
      return task.retryAt === null
        ? tkw("why.service_downSoon")
        : tkw("why.service_down", { time: formatMoment(task.retryAt) });
    case "attempts_used":
    case null:
      return tkw("why.attempts_used");
  }
}

/** Why the task stands in its group, in one sentence. */
export function whyOf(task: Task, nameOf: PersonName): string {
  const agent = agentOf(task);
  switch (task.status) {
    case "open":
      return task.tools.length === 0
        ? tkw("why.open")
        : tkw("why.openTools", { tools: task.tools.join(", ") });
    case "taken":
      return tkw("why.taken", { agent });
    case "blocked":
      return whyBlocked(task, nameOf);
    case "review":
      return tkw(task.forProspect ? "why.reviewProspect" : "why.review", { agent });
    case "done":
      return tkw("why.done", { who: task.agent?.name ?? nameOf(task.userId) });
    case "failed":
      return tkw("why.failed");
    case "cancelled":
      return tkw("why.cancelled");
  }
}
