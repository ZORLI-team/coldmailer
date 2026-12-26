// T-058: opens and clicks are kept for the workspace's retention days
// (TRACKING_RETENTION_DAYS at most) and deleted by the `tracking_retention`
// job of the every-minute Cron Trigger. Fake clock and hosts only.
import { TRACKING_RETENTION_DAYS } from "@ce/core/constants";
import { createEvent, EVENT_CATALOG, parseEvent } from "@ce/core/events";
import { createLogger } from "@ce/core/logger";
import { MS_PER_DAY } from "@ce/core/time";
import { eq, trackingExpiry } from "@ce/db";
import { describe, expect, it } from "vitest";
import { CRON_JOBS } from "../../cron/index.ts";
import { runHandler } from "../../events/run-handler.ts";
import {
  clock,
  db,
  deliveredText,
  fetchOn,
  followUp,
  sendContext,
  sentId,
  setTracking,
  tokensIn,
  trackedWorkspace,
  trackingRowsOf,
  useTracking,
} from "./fixtures/tracking.ts";
import { retentionRescheduler } from "./retention-change.ts";
import { purgeExpiredTracking } from "./retention.ts";

useTracking();

const logger = createLogger({ correlationId: "cor_test", sink: () => undefined });

async function clickedLink() {
  const tracked = await trackedWorkspace({ clicks: true });
  await sentId(sendContext(), followUp(tracked.mailbox));
  const [token = ""] = tokensIn(await deliveredText(tracked.mailbox), tracked.host.hostname, "/c/");
  const click = () =>
    fetchOn(`https://${tracked.host.hostname}/c/${token}`, {
      headers: { "cf-connecting-ip": "198.51.100.23" },
    });
  return { ...tracked, click };
}

async function dueAtOf(workspaceId: string) {
  const [row] = await db()
    .forInstance()
    .select(trackingExpiry, { where: eq(trackingExpiry.eventsWorkspaceId, workspaceId) });
  return row?.dueAt;
}

describe("tracking retention", () => {
  it("AC-F046-3 IP addresses are truncated before storage and events expire after TRACKING_RETENTION_DAYS", async () => {
    const { workspaceId, click } = await clickedLink();
    const first = clock.now();
    expect((await click()).status).toBe(302);
    clock.advance(200 * MS_PER_DAY);
    expect((await click()).status).toBe(302);
    const { rows } = await trackingRowsOf(workspaceId);
    expect(rows.map((row) => row.ipPrefix)).toEqual(["198.51.100.0/24", "198.51.100.0/24"]);
    expect(JSON.stringify(rows)).not.toContain("198.51.100.23");
    expect(rows[0]?.expiresAt).toBe(first + TRACKING_RETENTION_DAYS * MS_PER_DAY);
    expect(await dueAtOf(workspaceId)).toBe(rows[0]?.expiresAt);

    const runtime = sendContext().runtime;
    clock.set(first + TRACKING_RETENTION_DAYS * MS_PER_DAY - 1);
    expect(await purgeExpiredTracking(runtime, logger)).toEqual({ workspaces: 0, deleted: 0 });
    clock.advance(1);
    expect(await purgeExpiredTracking(runtime, logger)).toEqual({ workspaces: 1, deleted: 1 });
    const kept = (await trackingRowsOf(workspaceId)).rows;
    expect(kept.map((row) => row.id)).toEqual([rows[1]?.id]);
    expect(await dueAtOf(workspaceId)).toBe(rows[1]?.expiresAt);

    clock.set(rows[1]?.expiresAt ?? 0);
    expect(await purgeExpiredTracking(runtime, logger)).toEqual({ workspaces: 1, deleted: 1 });
    expect((await trackingRowsOf(workspaceId)).rows).toEqual([]);
    expect(await dueAtOf(workspaceId)).toBe(clock.now() + TRACKING_RETENTION_DAYS * MS_PER_DAY);
  });

  it("AC-F046-3 a workspace that keeps tracking for fewer days has its events deleted sooner", async () => {
    const { workspaceId, click } = await clickedLink();
    await setTracking(workspaceId, { clicks: true, retentionDays: 30 });
    const at = clock.now();
    expect((await click()).status).toBe(302);
    const [row] = (await trackingRowsOf(workspaceId)).rows;
    expect(row?.expiresAt).toBe(at + 30 * MS_PER_DAY);
    clock.set(at + 30 * MS_PER_DAY);
    await purgeExpiredTracking(sendContext().runtime, logger);
    expect((await trackingRowsOf(workspaceId)).rows).toEqual([]);
  });

  it("CR-139 lowering the retention days also deletes the opens and clicks already stored", async () => {
    const { workspaceId, click } = await clickedLink();
    const at = clock.now();
    expect((await click()).status).toBe(302);
    expect((await trackingRowsOf(workspaceId)).rows).toHaveLength(1);

    clock.set(at + 40 * MS_PER_DAY);
    await setTracking(workspaceId, { clicks: true, retentionDays: 30 });
    const { runtime } = sendContext();
    const changed = createEvent(
      EVENT_CATALOG.settingChanged,
      {
        workspaceId,
        correlationId: "cor_test",
        subject: "setting:tracking",
        payload: { scope: "workspace", section: "tracking", version: 2 },
      },
      { newId: runtime.newId, now: runtime.now },
    );
    const handler = retentionRescheduler(() => Promise.resolve(runtime));
    await runHandler(runtime, parseEvent(changed), handler, 1, logger);
    expect(await dueAtOf(workspaceId)).toBe(clock.now());
    await purgeExpiredTracking(runtime, logger);
    expect((await trackingRowsOf(workspaceId)).rows).toEqual([]);
  });

  it("AC-F046-3 the retention job runs as tracking_retention of the every-minute Cron Trigger", () => {
    expect(CRON_JOBS["* * * * *"]?.tracking_retention).toBe(purgeExpiredTracking);
  });
});
