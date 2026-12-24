/**
 * A seeded person's tasks (CR-185): one about their conversation, which an
 * agent gave up, and a lookup about their company whose result and history
 * name them, though nothing else links it to them. Fake values only.
 */
import { newId } from "@ce/core/ids";
import { taskHistory, taskLinks, tasks, taskSkips, type ScopedQuery } from "@ce/db";
import { MAILBOX, T0, type RowContext } from "./rows.ts";

export function taskRows(context: RowContext): ScopedQuery<unknown>[] {
  const { repository, company, person, contactId, thread } = context;
  const [reply, lookup, waiting] = [newId("tsk"), newId("tsk"), newId("tsk")];
  const [typeId, agentId] = [newId("tty"), newId("wrk")];
  const task = {
    typeId,
    typeVersion: 1,
    details: "",
    tools: [],
    companyId: company.companyId,
    forProspect: false,
    needsApproval: false,
    holdMs: 0,
    small: false,
    paid: false,
    needsPerson: false,
    priority: 0,
    priorityChosen: false,
    dueOrder: 0,
    attempt: 1,
    version: 1,
    failures: 0,
    tries: 0,
    waits: 0,
    createdBy: "test",
    createdByAgent: false,
  };
  const line = { typeId, version: 1, attempt: 1, agentId, failed: false } as const;
  const answers = {
    answer: { value: `${person.name} runs it`, sourceUrl: null, quote: null, checked: false },
  };
  return [
    repository.insert(tasks, {
      ...task,
      id: reply,
      workKey: reply,
      changeId: reply,
      title: "Answer the pricing question",
      status: "open",
      contactId,
      threadId: thread.threadId,
      mailboxId: MAILBOX.id,
      answers: {},
    }),
    repository.insert(taskHistory, {
      ...line,
      taskId: reply,
      kind: "given_back",
      mailboxId: MAILBOX.id,
      note: "They asked for a price.",
    }),
    repository.insert(taskSkips, { taskId: reply, agentId }),
    repository.insert(tasks, {
      ...task,
      id: lookup,
      workKey: lookup,
      changeId: lookup,
      title: "Who runs billing?",
      status: "done",
      answers,
      finishedAt: T0,
    }),
    repository.insert(taskHistory, { ...line, taskId: lookup, kind: "finished", answers }),
    // Names nobody, but waits for the task about their conversation.
    repository.insert(tasks, {
      ...task,
      id: waiting,
      workKey: waiting,
      changeId: waiting,
      title: "Sum up the week",
      status: "blocked",
      blockedReason: "waits_for_task",
      answers: {},
    }),
    repository.insert(taskLinks, { taskId: waiting, waitsForId: reply, ifItFails: "ask_person" }),
  ];
}
