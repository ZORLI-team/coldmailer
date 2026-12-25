/**
 * What finished tasks of a type can teach (CR-185): which ones a person
 * changed or turned down, and which went wrong. Read from the records of
 * what people did, also where the result went: the email approved in
 * Review, the answer sent from the inbox, the label set there.
 */
import { TASK_IMPROVE_READ } from "@ce/core/constants";
import { ANSWER_REPLY, READ_REPLY, RESEARCH_COMPANY, WRITE_FIRST_EMAIL } from "@ce/core/tasks";
import {
  and,
  angleReviews,
  desc,
  draftApprovals,
  drafts,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lt,
  or,
  taskHistory,
  tasks,
  triageResults,
  type ScopedRepository,
} from "@ce/db";
import type { Condition, TaskRow } from "../context.ts";

/** Tasks that ended with a result, used or turned down. */
export const ENDED = inArray(tasks.status, ["done", "failed"]);

/** Where a person changes the result after the task: it depends on what the product does with it. */
function changedLater(repository: ScopedRepository, key: string): Condition | undefined {
  switch (key) {
    case WRITE_FIRST_EMAIL:
      return repository.exists(
        angleReviews,
        and(
          eq(angleReviews.contactId, tasks.contactId),
          eq(angleReviews.runId, tasks.runId),
          eq(angleReviews.edited, true),
        ),
      );
    case RESEARCH_COMPANY:
      // It was found to fit, and a person said it does not.
      return repository.exists(
        angleReviews,
        and(eq(angleReviews.runId, tasks.runId), eq(angleReviews.reason, "not_fit")),
      );
    case ANSWER_REPLY:
      return repository.exists(
        drafts,
        and(
          eq(drafts.messageId, tasks.messageId),
          eq(drafts.isHolding, false),
          eq(drafts.isNudge, false),
          repository.exists(
            draftApprovals,
            and(eq(draftApprovals.draftId, drafts.id), eq(draftApprovals.edited, true)),
          ),
        ),
      );
    case READ_REPLY:
      return repository.exists(
        triageResults,
        and(eq(triageResults.messageId, tasks.messageId), eq(triageResults.source, "person")),
      );
    default:
      return undefined;
  }
}

const inHistory = (repository: ScopedRepository, ...what: (Condition | undefined)[]) =>
  repository.exists(taskHistory, and(eq(taskHistory.taskId, tasks.id), or(...what)));

/** A person changed the result, asked for changes, or did the task over. */
export function changedByPerson(repository: ScopedRepository, key: string): Condition | undefined {
  return or(
    inHistory(
      repository,
      eq(taskHistory.kind, "changes_asked"),
      and(eq(taskHistory.kind, "finished"), isNotNull(taskHistory.userId)),
    ),
    changedLater(repository, key),
  );
}

/** An agent's result had to be put right, or an agent could not do it. */
export const wentWrong = (repository: ScopedRepository): Condition | undefined =>
  inHistory(
    repository,
    eq(taskHistory.kind, "needs_fixing"),
    and(inArray(taskHistory.kind, ["blocked", "given_back"]), eq(taskHistory.failed, true)),
  );

export const teaches = (repository: ScopedRepository, key: string): Condition | undefined =>
  or(eq(tasks.status, "failed"), changedByPerson(repository, key), wentWrong(repository));

/** Whose tasks a suggestion looks at: one type's, of one mailbox's mail or of none. */
export interface Studied {
  readonly typeId: string;
  readonly key: string;
  readonly mailboxId: string | null;
}

export const ofMailbox = (mailboxId: string | null): Condition =>
  mailboxId === null ? isNull(tasks.mailboxId) : eq(tasks.mailboxId, mailboxId);

/** The last suggestion about the type from the same mail, before `before`; null when there was none. */
async function lastAsked(
  repository: ScopedRepository,
  { typeId, mailboxId }: Studied,
  before: number,
): Promise<number | null> {
  const [last] = await repository.select(tasks, {
    where: and(eq(tasks.aboutTypeId, typeId), ofMailbox(mailboxId), lt(tasks.createdAt, before)),
    orderBy: [desc(tasks.createdAt)],
    limit: 1,
  });
  return last?.createdAt ?? null;
}

export interface Study {
  /** The newest finished tasks since the last suggestion, or all when none of those teaches anything. */
  readonly finished: readonly TaskRow[];
  /** Those of them that teach something. */
  readonly cases: readonly TaskRow[];
}

async function studyOf(
  repository: ScopedRepository,
  { typeId, key, mailboxId }: Studied,
  since: number | null,
): Promise<Study> {
  const where = and(
    eq(tasks.typeId, typeId),
    isNotNull(tasks.finishedAt),
    since === null ? undefined : gt(tasks.finishedAt, since),
    ENDED,
    ofMailbox(mailboxId),
  );
  const newest = { orderBy: [desc(tasks.finishedAt)], limit: TASK_IMPROVE_READ };
  const finished = await repository.select(tasks, { where, ...newest });
  const oldest = finished.at(-1)?.finishedAt;
  if (oldest == null) return { finished, cases: [] };
  const cases = await repository.select(tasks, {
    where: and(where, gt(tasks.finishedAt, oldest - 1), teaches(repository, key)),
    ...newest,
  });
  return { finished, cases };
}

/** What was finished since the last suggestion before `before`. */
export async function newWork(
  repository: ScopedRepository,
  studied: Studied,
  before: number,
): Promise<Study> {
  return await studyOf(repository, studied, await lastAsked(repository, studied, before));
}

/** What a suggestion asked for at `askedAt` works from: the new work, or everything when that teaches nothing. */
export async function workToStudy(
  repository: ScopedRepository,
  studied: Studied,
  askedAt: number,
): Promise<Study> {
  const study = await newWork(repository, studied, askedAt);
  return study.cases.length > 0 ? study : await studyOf(repository, studied, null);
}
