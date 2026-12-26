// CR-123 PERF-7/DATA-3: the event log keeps EVENT_RETENTION_DAYS. In the
// purge hour, old dispatched events and processed marks go; an undispatched
// event (the sweep still owes it), a recent one, and one a dead letter waits
// on are kept. Outside the purge hour nothing is looked at.
import {
  D1_BOUND_PARAMETERS_MAX,
  EVENT_MARK_RETENTION_DAYS,
  EVENT_PURGE_HOUR_UTC,
  EVENT_PURGE_ROWS,
  EVENT_RETENTION_DAYS,
} from "@ce/core/constants";
import { createLogger } from "@ce/core/logger";
import { newId } from "@ce/core/ids";
import { MINUTES_PER_HOUR, MS_PER_DAY, MS_PER_HOUR, MS_PER_MINUTE } from "@ce/core/time";
import { deadLetters, inJsonList, outboxEvents, processedEvents, settings } from "@ce/db";
import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { migrate } from "../events/fixtures/database.ts";
import { testRuntime } from "../events/fixtures/runtime.ts";
import { DIRECTORY_SECTION_PREFIX } from "../platform/provisioning/records.ts";
import { purgeOldEvents } from "./event-retention.ts";

beforeAll(() => migrate(env.DB));

const logger = createLogger({ correlationId: newId("cor"), sink: () => undefined });

describe("event retention", () => {
  it("CR-123 PERF-7 deletes old dispatched events and marks, keeping what is still owed", async () => {
    const test = testRuntime();
    const { db } = test.runtime;
    const instance = db.forInstance();
    const event = (dispatched: boolean) => ({
      id: newId("evt"),
      type: "test.happened",
      version: 1,
      occurredAt: test.runtime.now(),
      subject: null,
      actor: null,
      correlationId: newId("cor"),
      causationId: null,
      payload: {},
      dispatchedAt: dispatched ? test.runtime.now() : null,
    });
    const old = event(true);
    const owed = event(false);
    const failed = event(true);
    const letter = (eventId: string) => ({
      eventId,
      handler: "h",
      eventType: "test.happened",
      errorCode: "x",
      errorMessage: "x",
      attempts: 3,
      firstFailedAt: test.runtime.now(),
      lastFailedAt: test.runtime.now(),
      message: null,
    });
    // CR-139: more waiting dead letters than D1 binds in one statement.
    const waiting = Array.from({ length: D1_BOUND_PARAMETERS_MAX }, () => letter(newId("evt")));
    await db.batch([
      ...instance.insertMany(deadLetters, waiting),
      instance.insert(outboxEvents, old),
      instance.insert(outboxEvents, owed),
      instance.insert(outboxEvents, failed),
      instance.insert(processedEvents, { eventId: old.id, handler: "h" }),
      instance.insert(deadLetters, letter(failed.id)),
    ]);
    test.clock.advance((EVENT_RETENTION_DAYS + 1) * MS_PER_DAY);
    const recent = event(true);
    await db.batch([instance.insert(outboxEvents, recent)]);

    // Move to minute 0 of the purge hour, first an hour before it.
    const now = new Date(test.runtime.now());
    const target = Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() + 1,
      EVENT_PURGE_HOUR_UTC,
    );
    test.clock.advance(target - MS_PER_HOUR - test.runtime.now());
    expect(await purgeOldEvents(test.runtime, logger)).toMatchObject({ ran: false });
    test.clock.advance(MS_PER_HOUR);
    const result = await purgeOldEvents(test.runtime, logger);
    expect(result).toMatchObject({ ran: true, events: 1 });

    const left = (await instance.select(outboxEvents)).map((row) => row.id).sort();
    expect(left).toEqual([owed.id, failed.id, recent.id].sort());
    expect(await instance.select(processedEvents)).toEqual([]);
  });

  it("CR-229 deletes a backlog larger than one part, and leaves other accounts' events", async () => {
    const test = testRuntime();
    const { db } = test.runtime;
    const repository = db.forInstance();
    const other = db.forWorkspace(newId("ws"));
    const event = () => ({
      id: newId("evt"),
      type: "test.happened",
      version: 1,
      occurredAt: test.runtime.now(),
      subject: null,
      actor: null,
      correlationId: newId("cor"),
      causationId: null,
      payload: {},
      dispatchedAt: test.runtime.now(),
    });
    const others = event();
    const marks = Array.from({ length: EVENT_PURGE_ROWS + 1 }, () => ({
      eventId: newId("evt"),
      handler: "h",
    }));
    await db.batch([
      repository.insert(outboxEvents, event()),
      other.insert(outboxEvents, others),
      ...repository.insertMany(processedEvents, marks),
    ]);
    test.clock.advance((EVENT_RETENTION_DAYS + 1) * MS_PER_DAY);
    const now = new Date(test.runtime.now());
    const hour = Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() + 1,
      EVENT_PURGE_HOUR_UTC,
    );
    test.clock.advance(hour - test.runtime.now());
    expect(await purgeOldEvents(test.runtime, logger)).toMatchObject({ ran: true });
    expect(await repository.select(processedEvents)).toEqual([]);
    expect((await other.select(outboxEvents)).map(({ id }) => id)).toEqual([others.id]);
  });

  it("CR-230 a workspace's marks go after EVENT_MARK_RETENTION_DAYS, its events and what is owed stay", async () => {
    const test = testRuntime();
    const { db } = test.runtime;
    const workspaceId = newId("ws");
    await db.forInstance().insert(settings, {
      section: `${DIRECTORY_SECTION_PREFIX}marks`,
      value: { workspaceId },
      updatedBy: null,
    });
    const repository = db.forWorkspace(workspaceId);
    const event = (dispatchedAt: number | null) => ({
      id: newId("evt"),
      type: "test.happened",
      version: 1,
      occurredAt: test.runtime.now(),
      subject: null,
      actor: null,
      correlationId: newId("cor"),
      causationId: null,
      payload: {},
      dispatchedAt,
    });
    const sent = event(test.runtime.now());
    const owed = event(null);
    const mark = (eventId: string) => repository.insert(processedEvents, { eventId, handler: "h" });
    await db.batch([
      repository.insert(outboxEvents, sent),
      repository.insert(outboxEvents, owed),
      mark(sent.id),
      mark(owed.id),
    ]);
    const purge = async (days: number) => {
      const now = new Date(test.runtime.now() + days * MS_PER_DAY);
      const hour = Date.UTC(
        now.getUTCFullYear(),
        now.getUTCMonth(),
        now.getUTCDate(),
        EVENT_PURGE_HOUR_UTC,
      );
      // Its place in the directory decides the minute.
      for (let minute = 0; minute < MINUTES_PER_HOUR; minute += 1) {
        test.clock.advance(hour + minute * MS_PER_MINUTE - test.runtime.now());
        await purgeOldEvents(test.runtime, logger);
      }
      const marks = await repository.select(processedEvents, {
        where: inJsonList(processedEvents.eventId, [sent.id, owed.id]),
      });
      return marks.map(({ eventId }) => eventId).sort();
    };
    expect(await purge(EVENT_MARK_RETENTION_DAYS - 1)).toEqual([sent.id, owed.id].sort());
    expect(await purge(2)).toEqual([owed.id]);
    const events = await repository.select(outboxEvents, {
      where: inJsonList(outboxEvents.id, [sent.id, owed.id]),
    });
    expect(events).toHaveLength(2);
  });
});
