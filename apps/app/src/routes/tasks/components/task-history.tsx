/** Everything that happened to a task (CR-185), newest first: who, what and when, with the note they left. */
import { ActivityItem, ActivityLog } from "@ce/ui";
import type { IconName } from "@ce/ui/icons";
import { useAges } from "../../../lib/ages.ts";
import type { TaskDetail, TaskHistoryLine } from "../queries.ts";
import type { PersonName } from "./labels.ts";
import { tkw, type TasksWord } from "./messages.ts";

const HELD: readonly TaskHistoryLine["kind"][] = ["hold_ended", "blocked", "needs_fixing", "late"];

const REASONS: Readonly<Record<string, TasksWord>> = {
  tool_missing: "giveBack.tool_missing",
  service_down: "giveBack.service_down",
  info_missing: "giveBack.info_missing",
  cannot_do: "giveBack.cannot_do",
  // Why the product cancelled a task by itself.
  wrote_again: "history.wrote_again",
  labelled: "history.labelled",
  answered: "history.answered",
  they_answered: "history.they_answered",
  researched_again: "history.researched_again",
  asked_again: "history.asked_again",
  not_needed: "history.not_needed",
  no_more_mail: "history.no_more_mail",
};

/** Why an agent gave the task back, why it was cancelled, or which fields a result still needs. */
function detailOf({ data }: TaskHistoryLine, task: TaskDetail): string | null {
  const { tool, fields } = data ?? {};
  const reason = data?.["reason"] ?? data?.["why"];
  if (typeof tool === "string") return tkw("giveBack.toolNamed", { tool });
  const why = typeof reason === "string" ? REASONS[reason] : undefined;
  if (why !== undefined) return tkw(why);
  const without = data?.["without"];
  if (Array.isArray(without)) {
    const titles = task.waitsFor.filter(({ id }) => without.includes(id)).map(({ title }) => title);
    return titles.length === 0 ? null : tkw("history.without", { tasks: titles.join(", ") });
  }
  if (!Array.isArray(fields) || fields.length === 0) return null;
  const labels = fields.map((each) => {
    // A result that needs fixing names each field with its problem's code.
    const name = each.split(":")[0] ?? each;
    return task.fields.find((field) => field.name === name)?.label;
  });
  const known = [...new Set(labels.filter((label) => label !== undefined))];
  return known.length === 0 ? null : tkw("history.fields", { fields: known.join(", ") });
}

export function TaskHistory({ task, nameOf }: { task: TaskDetail; nameOf: PersonName }) {
  const { moment } = useAges();
  return (
    <ActivityLog aria-label={tkw("history")}>
      {task.history.toReversed().map((line) => {
        const { agent, userId } = line;
        const held = HELD.includes(line.kind);
        const icon: IconName = held ? "needsYou" : agent === null ? "personas" : "agentAction";
        const who = agent?.name ?? (userId === null ? tkw("history.system") : nameOf(userId));
        const detail = detailOf(line, task);
        return (
          <ActivityItem
            key={line.version}
            actor={held ? "held" : agent === null ? "person" : "agent"}
            icon={icon}
            text={tkw(`history.${line.kind}`, { who })}
            meta={
              <>
                {moment(line.at)}
                {detail === null ? null : <span className="ce-task__line">{detail}</span>}
                {line.note === null ? null : <span className="ce-task__line">{line.note}</span>}
              </>
            }
          />
        );
      })}
    </ActivityLog>
  );
}
