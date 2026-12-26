/**
 * Retention of the event log (CR-123, PERF-7/DATA-3): the `event_retention`
 * job of the every-minute Cron Trigger runs through hour
 * EVENT_PURGE_HOUR_UTC each day. Each minute it takes the workspaces whose
 * place in the directory falls on that minute (so a large instance is spread
 * over the hour; the instance's own events go at minute 0) and deletes their
 * dispatched events and processed marks older than EVENT_RETENTION_DAYS, a
 * part at a time (CR-229). A workspace's marks go after EVENT_MARK_RETENTION_DAYS (CR-230).
 * An event a dead letter still waits on is kept, so it can be replayed.
 * Undispatched events are never deleted: the outbox sweep still owes them.
 * Expired idempotency keys of create requests go in the same pass.
 */
import {
  ADDRESS_CHECK_SENDS_WINDOW_MINUTES,
  EVENT_MARK_RETENTION_DAYS,
  EVENT_PURGE_HOUR_UTC,
  EVENT_PURGE_PARTS_MAX,
  EVENT_PURGE_ROWS,
  EVENT_RETENTION_DAYS,
  IDEMPOTENCY_KEY_TTL_SECONDS,
} from "@ce/core/constants";
import { toAppError } from "@ce/core/errors";
import { idSchema, type Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { MINUTES_PER_HOUR, MS_PER_DAY, MS_PER_MINUTE, MS_PER_SECOND } from "@ce/core/time";
import {
  and,
  deadLetters,
  eq,
  gte,
  addressChecks,
  idempotencyKeys,
  isNotNull,
  isNull,
  lt,
  lte,
  outboxEvents,
  processedEvents,
  settings,
  type ScopedRepository,
  inJsonList,
  not,
} from "@ce/db";
import type { EventRuntime } from "../events/runtime.ts";
import { DIRECTORY_SECTION_PREFIX } from "../platform/provisioning/records.ts";

/** Sorts after every character a BuildBase id holds, to end the prefix range. */
const PREFIX_END = "~";
const entrySchema = idSchema("ws");

export interface EventPurge {
  /** False outside the purge hour. */
  readonly ran: boolean;
  readonly accounts: number;
  readonly events: number;
}

/** Every provisioned workspace, in directory order. */
export async function workspaceIds(runtime: EventRuntime): Promise<Id<"ws">[]> {
  const rows = await runtime.db.forInstance().select(settings, {
    where: and(
      gte(settings.section, DIRECTORY_SECTION_PREFIX),
      lte(settings.section, `${DIRECTORY_SECTION_PREFIX}${PREFIX_END}`),
    ),
    orderBy: [settings.section],
  });
  return rows.flatMap((row) => {
    const value = row.value as { workspaceId?: unknown };
    const parsed = entrySchema.safeParse(value.workspaceId);
    return parsed.success ? [parsed.data] : [];
  });
}

/**
 * The account's old events and marks, oldest first, EVENT_PURGE_ROWS of each at
 * a time: one statement for all of them would hold the database for minutes,
 * or be refused, once there are millions (CR-229). Answers how many events went.
 */
async function purgeLog(
  runtime: EventRuntime,
  repository: ScopedRepository,
  cutoff: number,
  kept: readonly string[],
): Promise<number> {
  const oldEvents = and(
    isNotNull(outboxEvents.dispatchedAt),
    lt(outboxEvents.createdAt, cutoff),
    kept.length === 0 ? undefined : not(inJsonList(outboxEvents.id, kept)),
  );
  // The instance's own marks also say when BuildBase last called, so they stay as long as events.
  const marksKept =
    repository.workspaceId === null ? EVENT_RETENTION_DAYS : EVENT_MARK_RETENTION_DAYS;
  const oldMarks = and(
    lt(processedEvents.createdAt, runtime.now() - marksKept * MS_PER_DAY),
    kept.length === 0 ? undefined : not(inJsonList(processedEvents.eventId, kept)),
    // An event still owed is sent again: its marks say which handlers are done.
    not(
      repository.exists(
        outboxEvents,
        and(isNull(outboxEvents.dispatchedAt), eq(outboxEvents.id, processedEvents.eventId)),
      ),
    ),
  );
  let deleted = 0;
  for (let part = 0; part < EVENT_PURGE_PARTS_MAX; part += 1) {
    const [events, marks] = await runtime.db.batch([
      repository.deleteSome(outboxEvents, EVENT_PURGE_ROWS, oldEvents, outboxEvents.createdAt),
      repository.deleteSome(processedEvents, EVENT_PURGE_ROWS, oldMarks, processedEvents.createdAt),
    ]);
    deleted += events.length;
    if (events.length < EVENT_PURGE_ROWS && marks.length < EVENT_PURGE_ROWS) break;
  }
  return deleted;
}

async function purgeAccount(
  runtime: EventRuntime,
  repository: ScopedRepository,
  cutoff: number,
): Promise<number> {
  const waiting = await repository.select(deadLetters, { where: isNull(deadLetters.replayedAt) });
  const kept = waiting.map((letter) => letter.eventId);
  await runtime.db.batch([
    // Idempotency keys past IDEMPOTENCY_KEY_TTL_SECONDS (CR-123, API-3); a create clears its own too.
    repository.delete(
      idempotencyKeys,
      lt(idempotencyKeys.createdAt, runtime.now() - IDEMPOTENCY_KEY_TTL_SECONDS * MS_PER_SECOND),
    ),
    // SMTP address checks whose code and send window have both passed (CR-144).
    repository.delete(
      addressChecks,
      and(
        lt(addressChecks.expiresAt, runtime.now()),
        lt(
          addressChecks.windowStartedAt,
          runtime.now() - ADDRESS_CHECK_SENDS_WINDOW_MINUTES * MS_PER_MINUTE,
        ),
      ),
    ),
  ]);
  return await purgeLog(runtime, repository, cutoff, kept);
}

export async function purgeOldEvents(runtime: EventRuntime, logger: Logger): Promise<EventPurge> {
  const now = new Date(runtime.now());
  if (now.getUTCHours() !== EVENT_PURGE_HOUR_UTC) return { ran: false, accounts: 0, events: 0 };
  const minute = now.getUTCMinutes();
  const cutoff = runtime.now() - EVENT_RETENTION_DAYS * MS_PER_DAY;
  const due = (await workspaceIds(runtime)).filter((_, at) => at % MINUTES_PER_HOUR === minute);
  const accounts: ScopedRepository[] = due.map((id) => runtime.db.forWorkspace(id));
  if (minute === 0) accounts.push(runtime.db.forInstance());
  let events = 0;
  for (const repository of accounts) {
    try {
      events += await purgeAccount(runtime, repository, cutoff);
    } catch (error) {
      logger.warn("event retention skipped an account", { code: toAppError(error).code });
    }
  }
  if (events > 0) logger.info("old events deleted", { accounts: accounts.length, events });
  return { ran: true, accounts: accounts.length, events };
}
