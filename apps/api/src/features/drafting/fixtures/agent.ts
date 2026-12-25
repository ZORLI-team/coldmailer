/**
 * A scripted agent for the tests about replies: a test says how it labels
 * the next reply (`labelAs`) and what it answers (`draftWith`), and running
 * the events that ask for that work has it take each task, finish it over
 * the API and have the result applied, as an agent of the mailbox's owner
 * would.
 */
import type { Id } from "@ce/core/ids";
import { REPLY_LABELS } from "@ce/core/tasks";
import { decide, Worker } from "../../tasks/fixtures/tasks-api.ts";
import type { TaskOutcome } from "../../tasks/work/answer.ts";
import { runHandlers as deliverQueued } from "../../triage/fixtures/triage.ts";

/** The owner of the harness's mailboxes. */
export const OWNER = "usr_owner";

export interface ScriptedLabel {
  readonly intent: string;
  readonly summary: string;
  readonly questions: readonly string[];
  /** The day they are back, or the day to write again. */
  readonly date: string | null;
}

export interface ScriptedAnswer {
  readonly body: string;
  readonly facts: readonly { readonly fact: string; readonly label: string }[];
}

const INTERESTED: ScriptedLabel = {
  intent: "interested",
  summary: "Asks whether it works with QuickBooks Online.",
  questions: ["Does it work with QuickBooks Online?"],
  date: null,
};

const labels: ScriptedLabel[] = [];
const answers: { answer: ScriptedAnswer; before: () => void }[] = [];

export function forgetScript(): void {
  labels.length = 0;
  answers.length = 0;
}

/** Scripts how the next reply is labelled. */
export function labelAs(overrides: Partial<ScriptedLabel> = {}): void {
  labels.push({ ...INTERESTED, ...overrides });
}

/** Scripts the next answer; `before` runs when it is finished and has not become a draft yet. */
export function draftWith(answer: ScriptedAnswer, before: () => void = () => undefined): void {
  answers.push({ answer, before });
}

const filled = (values: Record<string, unknown>) =>
  Object.entries(values)
    .filter(([, value]) => value !== null && (!Array.isArray(value) || value.length > 0))
    .map(([name, value]) => ({ name, value }));

function readingOf({ intent, summary, questions, date }: ScriptedLabel) {
  const label = Object.entries(REPLY_LABELS).find(([, value]) => value === intent)?.[0];
  return filled({ label, wants_to_see: false, summary, questions, date });
}

/** Takes the next task and finishes it; a person says yes where one has to. */
async function work(
  workspaceId: Id<"ws">,
  fields: { name: string; value: unknown }[],
): Promise<void> {
  const owner = { workspaceId, userId: OWNER };
  const worker = new Worker(owner);
  const task = await worker.take();
  const done: TaskOutcome = await worker.result(task, fields);
  if (!done.ok) throw new Error(`${done.message} ${JSON.stringify(done.fields ?? [])}`);
  if (done.task?.status !== "done") await decide(owner, task.id, "approve");
}

/**
 * Delivers the queued events of these types, then has the scripted agent do
 * the work they asked for: labels after `message.stored`, answers after
 * `triage.completed`.
 */
export async function runHandlers(workspaceId: Id<"ws">, types: readonly string[]) {
  const handled = await deliverQueued(workspaceId, types);
  if (types.includes("message.stored")) {
    await deliverQueued(workspaceId, ["triage.needs_review"]);
    for (const label of labels.splice(0)) await work(workspaceId, readingOf(label));
    await deliverQueued(workspaceId, ["task.finished"]);
  }
  if (types.includes("triage.completed"))
    for (const { answer, before } of answers.splice(0)) {
      await work(workspaceId, filled({ answer: answer.body, facts: answer.facts }));
      before();
      await deliverQueued(workspaceId, ["task.finished"]);
    }
  return handled;
}
