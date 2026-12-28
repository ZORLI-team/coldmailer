/**
 * The `placement_checks` job of the every-minute Cron Trigger (CR-252): for
 * each test that is due, it asks every mailbox still waited for where the
 * email is, by its Message-ID. It looks again every PLACEMENT_CHECK_MINUTES;
 * after PLACEMENT_WAIT_MINUTES a copy not found is `missing`, or `unread`
 * when the mailbox itself could not be read. It reads no text and changes
 * nothing in the mailbox.
 */
import { findsPlaces, MAIL_ERRORS, type MailPlace } from "@ce/adapters";
import {
  PLACEMENT_CHECK_MINUTES,
  PLACEMENT_TESTS_PER_SWEEP,
  PLACEMENT_WAIT_MINUTES,
} from "@ce/core/constants";
import { hasCode, toAppError } from "@ce/core/errors";
import { parseId, type Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { MS_PER_MINUTE } from "@ce/core/time";
import { and, eq, placementChecks, placementTests, type StoredPlacementCopy } from "@ce/db";
import { workerEnv } from "../../../config/index.ts";
import type { EventRuntime } from "../../../events/runtime.ts";
import { coordinatorOverrides } from "../../../objects/mailbox-coordinator/overrides.ts";
import { isWorkspaceActive } from "../../../platform/provisioning/directory.ts";
import { createVault } from "../../../platform/vault/index.ts";
import { usableMailbox } from "../../mailboxes/index.ts";
import { openMailbox, type AdapterContext } from "../../send/mailbox-adapter.ts";
import { mailNetwork } from "../../send/network.ts";
import {
  dueChecks,
  endChecks,
  findTest,
  type PlacementCheckRow,
  type PlacementTestRow,
} from "./store.ts";

async function placeIn(
  context: AdapterContext,
  workspaceId: Id<"ws">,
  mailboxId: Id<"mbx">,
  messageId: string,
): Promise<MailPlace | null> {
  const { address, provider } = await usableMailbox(context.db, workspaceId, mailboxId);
  const { adapter, tokenRefused } = await openMailbox(context, {
    id: mailboxId,
    workspaceId,
    address,
    provider,
  });
  try {
    if (!findsPlaces(adapter)) return null;
    try {
      return await adapter.placeOf(messageId);
    } catch (error) {
      if (tokenRefused === null || !hasCode(error, MAIL_ERRORS.unauthorized)) throw error;
      tokenRefused();
      return await adapter.placeOf(messageId);
    }
  } finally {
    await adapter.close();
  }
}

/** The copy with where it is now; `last` gives up on one not found. */
async function lookFor(
  context: AdapterContext,
  test: PlacementTestRow,
  workspaceId: Id<"ws">,
  copy: StoredPlacementCopy,
  last: boolean,
  logger: Logger,
): Promise<StoredPlacementCopy> {
  if (copy.result !== "waiting") return copy;
  const mailboxId = parseId(copy.mailboxId, "mbx");
  try {
    const place = await placeIn(context, workspaceId, mailboxId, test.rfcMessageId);
    if (place === null && !last) return copy;
    return { ...copy, result: place ?? "missing", resultAt: context.now() };
  } catch (error) {
    const { code, kind } = toAppError(error);
    logger.warn("placement test could not read a mailbox", { mailboxId, code, kind });
    return last ? { ...copy, result: "unread", resultAt: context.now() } : copy;
  }
}

/** Takes the check for this run; false when another run came first. */
async function claim(runtime: EventRuntime, due: PlacementCheckRow): Promise<boolean> {
  const [rows] = await runtime.db.batch([
    runtime.db
      .forInstance()
      .update(
        placementChecks,
        { dueAt: runtime.now() + PLACEMENT_CHECK_MINUTES * MS_PER_MINUTE },
        and(eq(placementChecks.testId, due.testId), eq(placementChecks.dueAt, due.dueAt)),
      ),
  ]);
  return rows.length > 0;
}

async function checkOne(
  runtime: EventRuntime,
  context: AdapterContext,
  due: PlacementCheckRow,
  logger: Logger,
): Promise<void> {
  const { db } = runtime;
  if (!(await claim(runtime, due))) return;
  const workspaceId = parseId(due.testWorkspaceId, "ws");
  const test = (await isWorkspaceActive(db, workspaceId))
    ? await findTest(db, workspaceId, due.testId)
    : null;
  if (test === null) {
    await db.batch([endChecks(db, due.testId)]);
    return;
  }
  const last = runtime.now() >= test.sentAt + PLACEMENT_WAIT_MINUTES * MS_PER_MINUTE;
  const copies = await Promise.all(
    test.copies.map((copy) => lookFor(context, test, workspaceId, copy, last, logger)),
  );
  const save = db
    .forWorkspace(workspaceId)
    .update(placementTests, { copies }, eq(placementTests.id, test.id));
  const finished = copies.every((copy) => copy.result !== "waiting");
  await db.batch(finished ? [save, endChecks(db, test.id)] : [save]);
  if (finished) logger.info("placement test finished", { testId: test.id });
}

export async function checkPlacementTests(runtime: EventRuntime, logger: Logger): Promise<number> {
  const due = await dueChecks(runtime.db, runtime.now(), PLACEMENT_TESTS_PER_SWEEP);
  if (due.length === 0) return 0;
  const env = await workerEnv();
  const { db, now } = runtime;
  const context: AdapterContext = {
    db,
    now,
    vault: createVault({
      db,
      env: { MASTER_KEY: coordinatorOverrides().masterKey ?? env.MASTER_KEY },
      now,
    }),
    coordinators: env.MAILBOX_COORDINATOR,
    network: mailNetwork(),
    correlationId: logger.correlationId,
  };
  for (const each of due) {
    try {
      await checkOne(runtime, context, each, logger);
    } catch (error) {
      const { code, kind } = toAppError(error);
      logger.error("placement test check failed", { testId: each.testId, code, kind });
    }
  }
  return due.length;
}
