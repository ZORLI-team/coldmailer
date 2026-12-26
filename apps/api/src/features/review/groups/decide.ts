/**
 * What a person decides about a group of first emails (CR-185): approve the
 * rest once the sample is read, stop, send the rest back to be written
 * again, or take the approvals back. Approving and taking back go on in
 * the queue, EMAIL_GROUP_BATCH_SIZE emails at a time (`handlers.ts`).
 */
import { AppError } from "@ce/core/errors";
import type { EventInput } from "@ce/core/events";
import { WRITE_FIRST_EMAIL } from "@ce/core/tasks";
import { and, emailGroups, eq, inArray, type RowChanges } from "@ce/db";
import { commitAndDispatch } from "../../../events/publish.ts";
import type { PersonaViewer } from "../../personas/visible.ts";
import { askForFirstEmails } from "../../tasks/first-emails/add.ts";
import { agentsDo } from "../../tasks/replies/setting.ts";
import { visiblePersonaIds } from "../queue.ts";
import type { DecisionContext } from "../reject.ts";
import { contactsById } from "../store.ts";
import { EMAIL_GROUP_ERRORS } from "./errors.ts";
import { batchQueued, groupChanged, type GroupAction } from "./events.ts";
import { emailsOf, readingOf } from "./state.ts";
import { groupById, type GroupRow, type GroupStatus } from "./store.ts";

/** The group, if the member may see its persona. */
export async function visibleGroup(
  { runtime }: Pick<DecisionContext, "runtime">,
  member: PersonaViewer,
  id: string,
): Promise<GroupRow> {
  const group = await groupById(runtime.db.forWorkspace(member.workspaceId), id);
  if (
    group === null ||
    !(await visiblePersonaIds(runtime.db, member, [group.personaId])).has(group.personaId)
  )
    throw new AppError(EMAIL_GROUP_ERRORS.notFound);
  return group;
}

function assertIn(group: GroupRow, statuses: readonly GroupStatus[]): void {
  if (!statuses.includes(group.status))
    throw new AppError(EMAIL_GROUP_ERRORS.wrongState, { details: { status: group.status } });
}

interface Queued {
  readonly action: GroupAction;
  readonly baseUrl: string;
}

/** Moves the group on from the state it was read in; one that moved meanwhile stays as it is. */
export async function move(
  context: DecisionContext,
  member: PersonaViewer,
  group: GroupRow,
  changes: RowChanges<typeof emailGroups> & { readonly status: GroupStatus },
  queued?: Queued,
): Promise<void> {
  const { runtime, logger, correlationId } = context;
  const { workspaceId, userId } = member;
  const workspace = runtime.db.forWorkspace(workspaceId);
  const events = { ...runtime, actor: userId, correlationId };
  const emitted: EventInput[] = [groupChanged(events, workspaceId, group, changes.status)];
  if (queued !== undefined)
    emitted.push(batchQueued(events, workspaceId, group.id, queued.action, queued.baseUrl));
  await commitAndDispatch(
    runtime,
    workspace
      .unitOfWork()
      .add(
        workspace.update(
          emailGroups,
          { decidedBy: userId, decidedAt: runtime.now(), ...changes },
          and(eq(emailGroups.id, group.id), inArray(emailGroups.status, [group.status])),
        ),
      ),
    emitted,
    logger,
  );
  logger.info("email group changed", { groupId: group.id, status: changes.status });
}

/** Approves every email of the group that is left, once its whole sample is read and approved. */
export async function approveRest(
  context: DecisionContext,
  member: PersonaViewer,
  id: string,
  input: { readonly editsOnlyThere: boolean; readonly baseUrl: string },
): Promise<void> {
  const group = await visibleGroup(context, member, id);
  const again = { action: "approve", baseUrl: input.baseUrl } as const;
  // Asked again while the rest is being approved: it goes on from where it is.
  if (group.status === "approving") {
    await move(context, member, group, { status: "approving" }, again);
    return;
  }
  assertIn(group, ["reading"]);
  const { toRead, edited } = readingOf(
    await emailsOf(context.runtime.db.forWorkspace(member.workspaceId), group),
  );
  if (toRead.length > 0)
    throw new AppError(EMAIL_GROUP_ERRORS.sampleUnread, { details: { toRead: toRead.length } });
  if (edited.length > 0 && !input.editsOnlyThere)
    throw new AppError(EMAIL_GROUP_ERRORS.editsUnanswered, { details: { edited: edited.length } });
  await move(context, member, group, { status: "approving" }, again);
}

/** Stops the group: what was approved stays approved, and nothing else is. */
export async function stopGroup(
  context: DecisionContext,
  member: PersonaViewer,
  id: string,
  note: string | null,
): Promise<void> {
  const group = await visibleGroup(context, member, id);
  assertIn(group, ["reading", "approving"]);
  await move(context, member, group, { status: "stopped", stopReason: "by_person", note });
}

/** Sends the waiting emails of a stopped group back to be written again, with the person's reason. */
export async function sendBack(
  context: DecisionContext,
  member: PersonaViewer,
  id: string,
  note: string,
): Promise<void> {
  const group = await visibleGroup(context, member, id);
  assertIn(group, ["stopped"]);
  const { runtime, logger, correlationId } = context;
  const { workspaceId } = member;
  const repository = runtime.db.forWorkspace(workspaceId);
  if (!(await agentsDo(repository, WRITE_FIRST_EMAIL)))
    throw new AppError(EMAIL_GROUP_ERRORS.noAgents);
  const waiting = (await emailsOf(repository, group)).filter(({ state }) => state === "waiting");
  const people = await contactsById(
    repository,
    waiting.map(({ item }) => item.contactId),
  );
  const companyOf = new Map(people.map(({ id, companyId }) => [id, companyId]));
  const tasks = { runtime, repository, workspaceId, correlationId, logger };
  // Each task names its email, so doing this again after a failure adds none twice.
  for (const { item } of waiting) {
    const companyId = companyOf.get(item.contactId);
    if (companyId == null) continue;
    await askForFirstEmails(
      tasks,
      { companyId, runId: item.runId },
      { only: [item.contactId], sentBack: note },
    );
  }
  await move(context, member, group, { status: "sent_back", note });
}

/** Takes back every approval of the group whose email has not been sent. */
export async function undoGroup(
  context: DecisionContext,
  member: PersonaViewer,
  id: string,
  baseUrl: string,
): Promise<void> {
  const group = await visibleGroup(context, member, id);
  assertIn(group, ["approved", "stopped", "undoing"]);
  await move(context, member, group, { status: "undoing" }, { action: "undo", baseUrl });
}
