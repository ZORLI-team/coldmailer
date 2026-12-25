/**
 * One finished task told in a few lines (CR-185): how it ended, what people
 * said, what they changed and what the checks refused. Words of results may
 * hold a prospect's, so they are quoted as someone else's.
 */
import { TASK_NOTE_MAX_CHARACTERS, TASK_SENT_MAX_CHARACTERS } from "@ce/core/constants";
import { quoteUntrusted } from "@ce/core/untrusted";
import { FIRST_EMAIL_SLOTS, REPLY_LABELS, thinkingIn, type TaskAnswers } from "@ce/core/tasks";
import {
  and,
  angleReviews,
  asc,
  draftApprovals,
  drafts,
  eq,
  inJsonList,
  taskHistory,
  triageResults,
  type Row,
  type ScopedRepository,
} from "@ce/db";
import type { TaskRow } from "../context.ts";

type Review = Row<typeof angleReviews>;
type HistoryRow = Row<typeof taskHistory>;

/** What became of the results of these tasks, by task id where it is one's own. */
interface Aftermath {
  readonly history: ReadonlyMap<string, readonly HistoryRow[]>;
  readonly reviews: readonly Review[];
  readonly edits: ReadonlyMap<string, Row<typeof draftApprovals>["diff"]>;
  readonly labels: ReadonlyMap<string, string | null>;
}

const present = (ids: readonly (string | null)[]) => ids.filter((id) => id !== null);

async function aftermathOf(
  repository: ScopedRepository,
  cases: readonly TaskRow[],
): Promise<Aftermath> {
  const messageIds = present(cases.map(({ messageId }) => messageId));
  const [lines, reviews, written, labels] = await Promise.all([
    repository.select(taskHistory, {
      where: inJsonList(
        taskHistory.taskId,
        cases.map(({ id }) => id),
      ),
      orderBy: [asc(taskHistory.version)],
    }),
    repository.select(angleReviews, {
      where: inJsonList(angleReviews.runId, present(cases.map(({ runId }) => runId))),
    }),
    repository.select(drafts, {
      where: and(
        inJsonList(drafts.messageId, messageIds),
        eq(drafts.isHolding, false),
        eq(drafts.isNudge, false),
      ),
    }),
    repository.select(triageResults, {
      where: and(
        inJsonList(triageResults.messageId, messageIds),
        eq(triageResults.source, "person"),
      ),
    }),
  ]);
  const approvals = await repository.select(draftApprovals, {
    where: and(
      inJsonList(
        draftApprovals.draftId,
        written.map(({ id }) => id),
      ),
      eq(draftApprovals.edited, true),
    ),
    orderBy: [asc(draftApprovals.approvedAt)],
  });
  const messageOf = new Map(written.map(({ id, messageId }) => [id, messageId]));
  return {
    history: new Map(
      cases.map(({ id }) => [id, lines.filter(({ taskId }) => taskId === id)] as const),
    ),
    reviews,
    edits: new Map(approvals.map(({ draftId, diff }) => [messageOf.get(draftId) ?? "", diff])),
    labels: new Map(labels.map(({ messageId, intent }) => [messageId, intent])),
  };
}

const cut = (text: string, most: number) => (text.length > most ? `${text.slice(0, most)}…` : text);

const shown = (value: unknown): string =>
  cut(typeof value === "string" ? value : JSON.stringify(value ?? null), TASK_SENT_MAX_CHARACTERS);

const changedTo = (name: string, before: unknown, after: unknown) =>
  `${name}: "${shown(before)}" became "${shown(after)}"`;

/** The fields a person's own result has otherwise than the agent's. */
function doneOver(lines: readonly HistoryRow[]): string[] {
  const own = lines.findLast(({ kind, userId }) => kind === "finished" && userId !== null);
  if (own?.answers == null) return [];
  const byAgent: TaskAnswers =
    lines.findLast(({ agentId, answers }) => agentId !== null && answers !== null)?.answers ?? {};
  return Object.entries(own.answers).flatMap(([name, { value }]) =>
    JSON.stringify(byAgent[name]?.value) === JSON.stringify(value)
      ? []
      : [changedTo(name, byAgent[name]?.value, value)],
  );
}

function editsOf(task: TaskRow, { history, reviews, edits, labels }: Aftermath): string[] {
  const review = reviews.find(
    ({ contactId, runId }) => contactId === task.contactId && runId === task.runId,
  );
  const slots = review?.edited === true ? (review.slots ?? {}) : {};
  const diff = (edits.get(task.messageId ?? "") ?? []).filter(({ op }) => op !== "same");
  const label = labels.get(task.messageId ?? "") ?? null;
  return [
    ...doneOver(history.get(task.id) ?? []),
    ...FIRST_EMAIL_SLOTS.flatMap((name) => {
      const written = task.answers[name]?.value;
      const approved = slots[name];
      return approved === undefined || written === undefined || approved === written
        ? []
        : [changedTo(name, written, approved)];
    }),
    ...(task.answers["answer"] === undefined
      ? []
      : diff.map(({ op, text }) => `${op}: "${shown(text)}"`)),
    ...(label === null || task.answers["label"] === undefined
      ? []
      : [changedTo("label", task.answers["label"].value, labelNamed(label))]),
  ];
}

/** The label as the task's form names it. */
const labelNamed = (intent: string): string =>
  Object.entries(REPLY_LABELS).find(([, value]) => value === intent)?.[0] ?? intent;

const END = { done: "used", failed: "turned down" } as const;

function told(task: TaskRow, aftermath: Aftermath): string {
  const lines = aftermath.history.get(task.id) ?? [];
  const said = lines.flatMap(({ kind, note, userId }) =>
    note !== null &&
    userId !== null &&
    (kind === "changes_asked" || kind === "rejected" || kind === "finished")
      ? [`- A person said (${kind.replace("_", " ")}): ${note}`]
      : [],
  );
  const refused = lines.flatMap(({ kind, data }) =>
    kind === "needs_fixing" || kind === "blocked"
      ? [data?.["fields"] ?? []].flat().map(String)
      : [],
  );
  const gaveUp = lines.flatMap(({ kind, failed, note }) =>
    kind === "given_back" && failed && note !== null ? [note] : [],
  );
  const unfit = aftermath.reviews.some(
    ({ runId, reason }) => task.contactId === null && runId === task.runId && reason === "not_fit",
  );
  const edits = editsOf(task, aftermath);
  const { whyNow } = thinkingIn(task.answers);
  return [
    `### ${task.id} (version ${String(task.typeVersion)}, ${END[task.status as keyof typeof END]})`,
    ...(whyNow === null ? [] : [`- Written because: ${whyNow}`]),
    ...said,
    ...(unfit ? ["- It was found to fit, and a person said it does not"] : []),
    ...(refused.length === 0 ? [] : [`- Checks refused: ${[...new Set(refused)].join("; ")}`]),
    ...(edits.length === 0
      ? []
      : [
          `- A person changed:\n${quoteUntrusted("changes", cut(edits.join("\n"), TASK_NOTE_MAX_CHARACTERS))}`,
        ]),
    ...(gaveUp.length === 0
      ? []
      : [`- An agent gave it up:\n${quoteUntrusted("agent note", gaveUp.join("\n"))}`]),
  ].join("\n");
}

export async function toldCases(
  repository: ScopedRepository,
  cases: readonly TaskRow[],
): Promise<string[]> {
  const aftermath = await aftermathOf(repository, cases);
  return cases.map((task) => told(task, aftermath));
}
