/**
 * A nudge for people who showed interest and went quiet (CR-196): the event
 * handlers, registered in `src/events/handlers/index.ts`.
 *
 * - `message.sent` and `message.stored` (our own mail, from here or from the
 *   mailbox itself): an answer to someone who showed interest starts the
 *   wait; any mail of ours takes the place of a nudge not sent yet;
 * - `conversation.quiet`: the day has come and they are still quiet, so an
 *   agent is asked to write one short message. It becomes a draft in the
 *   same conversation, which a person approves like every other.
 *
 * A reply of theirs gets one nudge at most. With the task type switched off
 * there are none. Idempotent: the wait is replaced, and a reply has one task
 * and one draft of this kind.
 */
import type { EventEnvelope } from "@ce/core/events";
import { idSchema } from "@ce/core/ids";
import { NUDGE_QUIET } from "@ce/core/tasks";
import { parseWith } from "@ce/core/validation";
import { and, drafts, eq, followUps, inArray, messages, tasks, type Row } from "@ce/db";
import { z } from "zod";
import type { EventHandler, HandlerContext } from "../../../events/registry.ts";

export const NUDGE_HANDLERS = Object.freeze({
  answered: "tasks.nudge_scheduled",
  quiet: "tasks.nudge_to_write",
});

type SentRow = Row<typeof messages>;

const ours = z.object({
  messageId: idSchema("msg"),
  threadId: idSchema("thr").nullable(),
  direction: z.string().optional(),
});
const quiet = z.object({
  messageId: idSchema("msg"),
  threadId: idSchema("thr"),
  mailboxId: idSchema("mbx"),
});

/** The draft our message was sent from, under `<draft id>:<version>`; null for any other mail. */
async function draftOf({ repository }: HandlerContext, key: string | null) {
  const id = key?.split(":")[0] ?? "";
  if (id === "") return null;
  const [draft] = await repository.select(drafts, { where: eq(drafts.id, id), limit: 1 });
  return draft ?? null;
}

export const quietWatcher = (): EventHandler =>
  Object.freeze({
    name: NUDGE_HANDLERS.answered,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const payload = parseWith(ours, event.payload, { source: `${event.type} payload` });
      const { threadId } = payload;
      if (threadId === null || payload.direction === "inbound") return;
      const { repository } = context;
      const [theirs] = await repository.select(messages, {
        where: and(eq(messages.threadId, threadId), eq(messages.direction, "inbound")),
        limit: 1,
      });
      // Nobody wrote back yet: a sequence's own emails end here.
      if (theirs === undefined) return;
      const [sent] = await repository.select(messages, {
        where: eq(messages.id, payload.messageId),
        limit: 1,
      });
      if (sent === undefined) return;
      const draft = await draftOf(context, sent.idempotencyKey);
      if (draft?.isHolding === true) return;
      await replaceNudge(event, context, threadId);
      if (draft?.isNudge === true) return;
      await startWait(event, context, sent);
    },
  });

/** We wrote ourselves: a nudge not sent yet has nothing left to say. */
async function replaceNudge(event: EventEnvelope, context: HandlerContext, threadId: string) {
  const [{ cancelTasks, ofKind }, { taskContextOf }] = await Promise.all([
    import("../replies/list.ts"),
    import("../replies/handlers.ts"),
  ]);
  const work = await taskContextOf(event, context);
  await cancelTasks(
    work,
    and(eq(tasks.threadId, threadId), await ofKind(work, NUDGE_QUIET)),
    "answered",
  );
  context.add(
    context.repository.update(
      drafts,
      { status: "discarded", statusReason: "superseded" },
      and(
        eq(drafts.threadId, threadId),
        eq(drafts.isNudge, true),
        inArray(drafts.status, ["needs_input", "needs_approval"]),
      ),
    ),
  );
}

/** Notes the day to look again, when we answered someone who showed interest. */
async function startWait(event: EventEnvelope, context: HandlerContext, sent: SentRow) {
  const { repository } = context;
  const [{ quietDay, reachedOut }, { arrivedAt }, { followUpAt }, { taskContextOf }] =
    await Promise.all([
      import("./quiet.ts"),
      import("../../drafting/draft.ts"),
      import("../../contacts/outcomes/follow-ups.ts"),
      import("../replies/handlers.ts"),
    ]);
  const waiting = await reachedOut(repository, sent);
  if (waiting === null) return;
  const { runtime, workspaceId } = await taskContextOf(event, context);
  const dueOn = quietDay(arrivedAt(sent));
  const instance = runtime.db.forInstance();
  await runtime.db.batch([
    instance.delete(followUps, eq(followUps.threadId, waiting.threadId)),
    instance.insert(followUps, {
      ...waiting,
      threadWorkspaceId: workspaceId,
      kind: "quiet",
      dueOn,
      dueAt: followUpAt(dueOn),
    }),
  ]);
}

export const quietNudger = (): EventHandler =>
  Object.freeze({
    name: NUDGE_HANDLERS.quiet,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const reply = parseWith(quiet, event.payload, {
        source: "conversation.quiet payload",
      });
      const [{ agentsDo }, { askToNudge }, { taskContextOf }] = await Promise.all([
        import("../replies/setting.ts"),
        import("../replies/list.ts"),
        import("../replies/handlers.ts"),
      ]);
      if (!(await agentsDo(context.repository, NUDGE_QUIET))) return;
      await askToNudge(await taskContextOf(event, context), reply);
    },
  });
