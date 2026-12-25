// T-022: a refresh that fails is retried along RETRY_DELAYS_SECONDS; 429s,
// 5xx and timeouts count against the provider app's health and leave the
// mailbox Degraded after TOKEN_REFRESH_DEGRADED_AFTER; invalid_client marks
// the app Broken once and flags every mailbox under it (docs/REFERENCE.md,
// Token lifecycle; AC-F017-4).
import { RETRY_DELAYS_SECONDS, TOKEN_REFRESH_DEGRADED_AFTER } from "@ce/core/constants";
import { MS_PER_HOUR, MS_PER_SECOND } from "@ce/core/time";
import { describe, expect, it } from "vitest";
import { randomMasterKey } from "../../platform/vault/fixtures/vault.ts";
import {
  appRow,
  clock,
  connect,
  eventsOf,
  eventsOfApp,
  fireAlarm,
  provisionedWorkspace,
  providerApp,
  refreshed,
  refresher,
  refreshFailuresOf,
  setAppDisabled,
  useCoordinator,
} from "./fixtures/coordinator.ts";
import { coordinatorOverrides, setCoordinatorOverrides } from "./overrides.ts";
import { alarmOf } from "./pacing/fixtures/pacing.ts";

useCoordinator();

const typesOf = async (...args: Parameters<typeof eventsOf>) =>
  (await eventsOf(...args)).map((event) => event.type);

describe("refresh failures", () => {
  it("AC-F017-4 a 429, 5xx or timeout is retried along RETRY_DELAYS_SECONDS, counted for the app, and Degraded after TOKEN_REFRESH_DEGRADED_AFTER", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const app = await providerApp(workspaceId);
    const mailbox = await connect(workspaceId, app);
    const reasons = ["rate_limited", "server_error", "timeout"] as const;
    clock.advance(MS_PER_HOUR);
    for (const [index, reason] of reasons.entries()) {
      refresher.answers.push({ kind: "transient", reason });
      await fireAlarm(mailbox);
      const status = await mailbox.stub.status();
      const failures = index + 1;
      expect(status).toMatchObject({
        failures,
        health: failures >= TOKEN_REFRESH_DEGRADED_AFTER ? "degraded" : "healthy",
      });
      const delay = RETRY_DELAYS_SECONDS[Math.min(index, RETRY_DELAYS_SECONDS.length - 1)] ?? 0;
      expect(status?.nextRefreshAt).toBe(clock.now() + delay * MS_PER_SECOND);
      clock.advance(delay * MS_PER_SECOND);
    }
    expect(await refreshFailuresOf(workspaceId, app.id)).toHaveLength(reasons.length);
    const events = await eventsOf(workspaceId, mailbox.mailboxId);
    expect(
      events
        .filter((event) => event.type === "credential.refresh_failed")
        .map((event) => event.payload),
    ).toEqual(
      reasons.map((reason, index) => ({
        mailboxId: mailbox.mailboxId,
        providerAppId: app.id,
        reason,
        failures: index + 1,
      })),
    );
    expect(events.at(-1)).toMatchObject({
      type: "mailbox.health_changed",
      payload: { health: "degraded", previousHealth: "healthy" },
    });

    refresher.answers.push(refreshed("fake-access-token-1"));
    await fireAlarm(mailbox);
    expect(await mailbox.stub.status()).toMatchObject({ health: "healthy", failures: 0 });
    expect((await typesOf(workspaceId, mailbox.mailboxId)).slice(-2)).toEqual([
      "credential.refreshed",
      "mailbox.health_changed",
    ]);
  });

  it("AC-F021-1 the last retry delay repeats, and a 401 while a refresh keeps failing answers refresh_failed", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connect(workspaceId, await providerApp(workspaceId));
    clock.advance(MS_PER_HOUR);
    const delays: number[] = [];
    for (let attempt = 0; attempt <= RETRY_DELAYS_SECONDS.length; attempt += 1) {
      await fireAlarm(mailbox);
      const next = (await mailbox.stub.status())?.nextRefreshAt ?? 0;
      delays.push((next - clock.now()) / MS_PER_SECOND);
      clock.set(next);
    }
    expect(delays).toEqual([...RETRY_DELAYS_SECONDS, RETRY_DELAYS_SECONDS.at(-1)]);
    expect(await mailbox.stub.accessToken({ rejected: true })).toEqual({
      ok: false,
      reason: "refresh_failed",
    });
  });

  it("AC-F017-4 invalid_client marks the app Broken once and flags every mailbox under it", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const app = await providerApp(workspaceId);
    const first = await connect(workspaceId, app);
    const second = await connect(workspaceId, app);
    clock.advance(MS_PER_HOUR);
    refresher.answers.push({ kind: "invalid_client" });
    await fireAlarm(first);

    expect((await appRow(workspaceId, app.id))?.brokenAt).not.toBeNull();
    const broken = await eventsOfApp(workspaceId, app.id);
    expect(broken.filter((event) => event.type === "provider_app.broken")).toHaveLength(1);
    expect(broken.find((event) => event.type === "provider_app.broken")).toMatchObject({
      actor: "mailbox_coordinator",
      payload: { providerAppId: app.id, provider: "google", reason: "invalid_client" },
    });
    expect(await first.stub.status()).toMatchObject({ health: "degraded", failures: 1 });
    expect(await typesOf(workspaceId, first.mailboxId)).toEqual([
      "credential.refresh_failed",
      "mailbox.health_changed",
    ]);

    await fireAlarm(second);
    expect(refresher.requests).toHaveLength(1);
    expect(await second.stub.status()).toMatchObject({ health: "degraded", failures: 1 });
    const [failed] = await eventsOf(workspaceId, second.mailboxId);
    expect(failed?.payload).toMatchObject({ reason: "provider_app_unusable" });
    expect(await refreshFailuresOf(workspaceId, app.id)).toHaveLength(0);
  });

  it("AC-F017-1 a disabled app is not asked; the mailbox is Degraded and recovers once the app is usable", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const app = await providerApp(workspaceId);
    const mailbox = await connect(workspaceId, app);
    await setAppDisabled(workspaceId, app.id, true);
    clock.advance(MS_PER_HOUR);
    await fireAlarm(mailbox);
    expect(refresher.requests).toHaveLength(0);
    expect(await mailbox.stub.status()).toMatchObject({ health: "degraded" });
    expect(await mailbox.stub.accessToken()).toEqual({ ok: false, reason: "refresh_failed" });

    await setAppDisabled(workspaceId, app.id, false);
    refresher.answers.push(refreshed("fake-access-token-1"));
    clock.advance(MS_PER_HOUR);
    await fireAlarm(mailbox);
    expect(await mailbox.stub.status()).toMatchObject({ health: "healthy", failures: 0 });
  });

  it("T-022 no refresher, a refresher that throws or an unreadable answer is `unavailable`, retried, and not counted against the app", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const app = await providerApp(workspaceId);
    const mailbox = await connect(workspaceId, app);
    clock.advance(MS_PER_HOUR);
    refresher.answers.push(new Error("socket closed"), { kind: "refreshed", accessToken: "" });
    await fireAlarm(mailbox);
    await fireAlarm(mailbox);
    expect(refresher.requests).toHaveLength(2);
    const events = await eventsOf(workspaceId, mailbox.mailboxId);
    expect(events.map((event) => (event.payload as { reason?: string }).reason)).toEqual([
      "unavailable",
      "unavailable",
    ]);
    expect(await refreshFailuresOf(workspaceId, app.id)).toHaveLength(0);
    expect(await mailbox.stub.status()).toMatchObject({ failures: 2, health: "healthy" });
  });

  it("CR-139 a refresh that throws (the vault cannot be read) sets the alarm again instead of losing it", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connect(workspaceId, await providerApp(workspaceId));
    clock.advance(MS_PER_HOUR);
    const working = setCoordinatorOverrides({
      ...coordinatorOverrides(),
      masterKey: randomMasterKey(),
    });
    try {
      await fireAlarm(mailbox);
    } finally {
      setCoordinatorOverrides(working);
    }
    expect(await alarmOf(mailbox.stub)).toBe(
      clock.now() + (RETRY_DELAYS_SECONDS[0] ?? 0) * MS_PER_SECOND,
    );
    clock.advance((RETRY_DELAYS_SECONDS[0] ?? 0) * MS_PER_SECOND);
    refresher.answers.push(refreshed("fake-access-token-1"));
    await fireAlarm(mailbox);
    expect(refresher.requests).toHaveLength(1);
    expect(await mailbox.stub.status()).toMatchObject({ health: "healthy", failures: 0 });
  });
});
