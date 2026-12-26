// T-027: every mailbox's coordinator runs a catch-up sync every
// CATCHUP_SYNC_MINUTES, whether or not the provider pushes (AC-F021-4).
// Local D1, a fake clock, a scripted token refresher and a recording
// catch-up sync; no provider host.
import { CATCHUP_SYNC_MINUTES, TOKEN_REFRESH_SKEW_SECONDS } from "@ce/core/constants";
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { newId } from "@ce/core/ids";
import { MS_PER_HOUR, MS_PER_SECOND, SECONDS_PER_MINUTE } from "@ce/core/time";
import { describe, expect, it } from "vitest";
import {
  clock,
  connect,
  fireAlarm,
  logs,
  provisionedWorkspace,
  providerApp,
  refreshed,
  refresher,
  useCoordinator,
} from "../fixtures/coordinator.ts";
import { catchUpSyncs } from "./catch-up.ts";
import { alarmOf, idsOf, recordingCatchUp, untrackedMailbox } from "./fixtures/pacing.ts";

useCoordinator();
const catchUp = recordingCatchUp();

const CATCH_UP_MS = CATCHUP_SYNC_MINUTES * SECONDS_PER_MINUTE * MS_PER_SECOND;
const SKEW_MS = TOKEN_REFRESH_SKEW_SECONDS * MS_PER_SECOND;

describe("catch-up sync", () => {
  it("AC-F021-4 a connected mailbox's alarm runs the catch-up every CATCHUP_SYNC_MINUTES, between token refreshes", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connect(workspaceId, await providerApp(workspaceId));
    const connectedAt = clock.now();
    expect(await alarmOf(mailbox.stub)).toBe(connectedAt + CATCH_UP_MS);
    expect((await mailbox.stub.status())?.nextRefreshAt).toBe(connectedAt + MS_PER_HOUR - SKEW_MS);

    const catchUps = Math.floor((MS_PER_HOUR - SKEW_MS) / CATCH_UP_MS);
    for (let run = 1; run <= catchUps; run += 1) {
      clock.set(connectedAt + run * CATCH_UP_MS);
      expect(await fireAlarm(mailbox)).toBe(true);
    }
    expect(catchUp.runs.map((run) => [run.mailboxId, run.workspaceId, run.at, run.token])).toEqual(
      Array.from({ length: catchUps }, (_, index) => [
        mailbox.mailboxId,
        workspaceId,
        connectedAt + (index + 1) * CATCH_UP_MS,
        "fake-access-token-0",
      ]),
    );
    expect(refresher.requests).toHaveLength(0);

    // The token refresh comes before the next catch-up: the alarm refreshes only.
    const refreshAt = connectedAt + MS_PER_HOUR - SKEW_MS;
    expect(await alarmOf(mailbox.stub)).toBe(refreshAt);
    clock.set(refreshAt);
    refresher.answers.push(refreshed("fake-access-token-1"));
    await fireAlarm(mailbox);
    expect(refresher.requests).toHaveLength(1);
    expect(catchUp.runs).toHaveLength(catchUps);
    expect(await alarmOf(mailbox.stub)).toBe(connectedAt + (catchUps + 1) * CATCH_UP_MS);
  });

  it("AC-F021-4 a mailbox without tokens (SMTP and IMAP) gets the catch-up too, from startSync", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = untrackedMailbox(workspaceId);
    const started = clock.now();
    expect(await mailbox.stub.startSync(idsOf(mailbox))).toMatchObject({
      catchUpAt: started + CATCH_UP_MS,
    });
    expect(await alarmOf(mailbox.stub)).toBe(started + CATCH_UP_MS);
    clock.set(started + CATCH_UP_MS);
    await fireAlarm(mailbox);
    expect(catchUp.runs).toEqual([
      expect.objectContaining({ mailboxId: mailbox.mailboxId, token: "not_tracked" }),
    ]);
    expect(await mailbox.stub.pacing()).toMatchObject({
      lastCatchUpAt: started + CATCH_UP_MS,
      catchUpAt: started + 2 * CATCH_UP_MS,
    });
  });

  it("AC-F021-4 a failing catch-up is logged by code and the next one stays scheduled", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = untrackedMailbox(workspaceId);
    await mailbox.stub.startSync(idsOf(mailbox));
    catchUp.control.fail = new AppError(CORE_ERRORS.unavailable);
    clock.advance(CATCH_UP_MS);
    await fireAlarm(mailbox);
    expect(catchUp.runs).toHaveLength(1);
    expect(logs.some((line) => line.includes("catch-up sync failed"))).toBe(true);
    expect(await alarmOf(mailbox.stub)).toBe(clock.now() + CATCH_UP_MS);
  });

  it("T-031 syncNow runs the syncs at once, and a sync that polls brings the next run forward with runAgainBy", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = untrackedMailbox(workspaceId);
    await mailbox.stub.startSync(idsOf(mailbox));
    const pollMs = 90 * MS_PER_SECOND;
    const remove = catchUpSyncs.define({
      name: "test-poll",
      run(request) {
        request.runAgainBy(request.runtime.now() + pollMs);
        return Promise.resolve();
      },
    });
    try {
      const correlationId = newId("cor");
      await mailbox.stub.syncNow({ correlationId });
      expect(catchUp.runs.map((run) => run.correlationId)).toEqual([correlationId]);
      expect(await alarmOf(mailbox.stub)).toBe(clock.now() + pollMs);
      expect(await mailbox.stub.pacing()).toMatchObject({ lastCatchUpAt: clock.now() });
    } finally {
      remove();
    }
  });

  it("AC-F021-4 no catch-up while the mailbox needs reconnecting or once stopped; reconnecting brings it back", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connect(workspaceId, await providerApp(workspaceId));
    refresher.answers.push({ kind: "invalid_grant" });
    clock.advance(MS_PER_HOUR);
    await fireAlarm(mailbox);
    expect(catchUp.runs).toHaveLength(0);
    expect(await alarmOf(mailbox.stub)).toBeNull();

    await mailbox.stub.track({
      mailboxId: mailbox.mailboxId,
      workspaceId,
      provider: "google",
      providerAppId: mailbox.providerAppId,
      providerAppScope: "workspace",
      scopes: ["https://mail.google.example/scope"],
      expiresAt: clock.now() + MS_PER_HOUR,
      correlationId: newId("cor"),
    });
    // The missed catch-up is due at once.
    expect(await alarmOf(mailbox.stub)).toBeLessThanOrEqual(clock.now());
    await fireAlarm(mailbox);
    expect(catchUp.runs).toHaveLength(1);
    expect(await alarmOf(mailbox.stub)).toBe(clock.now() + CATCH_UP_MS);

    await mailbox.stub.stop({ correlationId: newId("cor"), causationId: null });
    expect(await alarmOf(mailbox.stub)).toBeNull();
    expect(await mailbox.stub.pacing()).toMatchObject({ stopped: true });
  });
});
