/**
 * Asking an agent to improve a task type (CR-185): after every
 * TASK_IMPROVE_AFTER finished tasks of which enough teach something, or when
 * a person asks. A type has one such task at a time, and a change is only
 * ever suggested. Work on private mail is looked at by itself, by agents of
 * people who may read it.
 */
import { TASK_IMPROVE_AFTER, TASK_IMPROVE_SIGNALS_MIN } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { IMPROVE_TYPE } from "@ce/core/tasks";
import { and, countAll, desc, eq, tasks } from "@ce/db";
import { visibleTo } from "../change.ts";
import type { TaskContext, TaskRow, TaskViewer } from "../context.ts";
import { createTask, type CreatedTask } from "../create.ts";
import { TASK_ERRORS } from "../errors.ts";
import { PRODUCT } from "../research/add.ts";
import { typeOf, typesOf, type TaskType } from "../types/store.ts";
import { ENDED, newWork, teaches } from "./cases.ts";

async function ask(
  context: TaskContext,
  type: TaskType,
  mailboxId: string | null,
  userId: string,
): Promise<CreatedTask> {
  return await createTask(
    context,
    { ...PRODUCT, userId },
    {
      type: IMPROVE_TYPE,
      title: `Improve "${type.content.name}"`,
      details: `Look at how the finished tasks of the type "${type.content.name}" turned out, and suggest one change to it, or say that it needs none.`,
      aboutTypeId: type.id,
      ...(mailboxId === null ? {} : { mailboxId }),
      cause: type.id,
      again: true,
    },
    { by: "product" },
  );
}

/** Asks when enough tasks of this one's type ended since the last suggestion; answers whether it did. */
export async function askWhenDue(context: TaskContext, ended: TaskRow): Promise<boolean> {
  const { runtime, repository } = context;
  if (ended.aboutTypeId !== null) return false;
  const types = await typesOf({ db: runtime.db, repository });
  const type = types.find(({ id }) => id === ended.typeId);
  const improving = types.find(({ key }) => key === IMPROVE_TYPE);
  if (type?.on !== true || improving?.on !== true) return false;
  const { mailboxId } = ended;
  const { finished, cases } = await newWork(
    repository,
    { typeId: type.id, key: type.key, mailboxId },
    // This very moment counts too.
    runtime.now() + 1,
  );
  if (finished.length < TASK_IMPROVE_AFTER || cases.length < TASK_IMPROVE_SIGNALS_MIN) return false;
  const { existing } = await ask(context, type, mailboxId, PRODUCT.userId);
  return !existing;
}

/** Asks now, for a person: about the work with the most to learn from that they may see. */
export async function askNow(
  context: TaskContext,
  viewer: TaskViewer,
  typeId: string,
): Promise<CreatedTask> {
  const { runtime, repository } = context;
  const type = await typeOf({ db: runtime.db, repository }, typeId);
  const [most] = await repository.aggregate(
    tasks,
    { mailboxId: tasks.mailboxId, cases: countAll },
    {
      where: and(
        eq(tasks.typeId, type.id),
        ENDED,
        visibleTo(viewer),
        teaches(repository, type.key),
      ),
      groupBy: [tasks.mailboxId],
      orderBy: [desc(countAll)],
      limit: 1,
    },
  );
  if (most === undefined || type.key === IMPROVE_TYPE)
    throw new AppError(TASK_ERRORS.nothingToLearn);
  return await ask(context, type, most.mailboxId, viewer.userId);
}
