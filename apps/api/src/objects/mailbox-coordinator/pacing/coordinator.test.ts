// T-027: the coordinator paces sends (AC-F021-2), and pauses on bounces and
// tells the owner through mailbox.paused (AC-F021-3). Local D1, a fake clock
// and a scripted token refresher; no provider host.
import {
  BOUNCE_PAUSE_RATE,
  RAMP_START_PER_DAY,
  RAMP_STEP_PER_DAY,
  SEND_SPACING_MAX_SECONDS,
  SEND_SPACING_MIN_SECONDS,
} from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import { MS_PER_DAY, MS_PER_HOUR, MS_PER_SECOND } from "@ce/core/time";
import { runInDurableObject } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import {
  clock,
  connect,
  eventsOf,
  fireAlarm,
  provisionedWorkspace,
  providerApp,
  queues,
  refresher,
  useCoordinator,
} from "../fixtures/coordinator.ts";
import { idsOf, nextMorning, untrackedMailbox } from "./fixtures/pacing.ts";
import { type SlotAnswer } from "./slots.ts";

useCoordinator();

function slotTime(answer: SlotAnswer | { ok: false }): number {
  if (!answer.ok) throw new Error("expected a slot");
  return answer.at;
}

describe("send slots", () => {
  it("AC-F021-2 the first slot is now, each next one a random SEND_SPACING gap later, up to the ramp's first-day cap", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = untrackedMailbox(workspaceId);
    const morning = nextMorning();
    const times: number[] = [];
    for (let index = 0; index < RAMP_START_PER_DAY; index += 1) {
      const answer = await mailbox.stub.reserveSlot({ ...idsOf(mailbox), key: `msg-${index}` });
      expect(answer).toMatchObject({
        ok: true,
        dailyCap: RAMP_START_PER_DAY,
        slotsThatDay: index + 1,
      });
      times.push(slotTime(answer));
    }
    expect(times[0]).toBe(morning);
    for (const [index, at] of times.slice(1).entries()) {
      const gap = (at - (times[index] ?? 0)) / MS_PER_SECOND;
      expect(gap).toBeGreaterThanOrEqual(SEND_SPACING_MIN_SECONDS);
      expect(gap).toBeLessThanOrEqual(SEND_SPACING_MAX_SECONDS);
    }
    // CR-139: free again once the first of the 24 hours' slots leaves them.
    expect(await mailbox.stub.reserveSlot({ ...idsOf(mailbox), key: "msg-over" })).toEqual({
      ok: false,
      reason: "daily_cap",
      retryAt: morning + MS_PER_DAY,
    });
    expect(await mailbox.stub.pacing()).toMatchObject({
      dailyCap: RAMP_START_PER_DAY,
      slotsToday: RAMP_START_PER_DAY,
      paused: false,
    });

    const nextDay = morning + MS_PER_DAY;
    clock.set(nextDay);
    const tomorrow = await mailbox.stub.reserveSlot({ ...idsOf(mailbox), key: "msg-over" });
    expect(tomorrow).toMatchObject({
      ok: true,
      at: nextDay,
      dailyCap: RAMP_START_PER_DAY + RAMP_STEP_PER_DAY,
      // The first day's later slots are still within its 24 hours.
      slotsThatDay: RAMP_START_PER_DAY,
    });
  });

  it("AC-F021-2 a retried send keeps its slot; a released slot is given back", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = untrackedMailbox(workspaceId);
    nextMorning();
    const first = await mailbox.stub.reserveSlot({ ...idsOf(mailbox), key: "msg-1" });
    clock.advance(MS_PER_SECOND);
    expect(await mailbox.stub.reserveSlot({ ...idsOf(mailbox), key: "msg-1" })).toEqual(first);
    await mailbox.stub.releaseSlot({ key: "msg-1" });
    expect(await mailbox.stub.pacing()).toMatchObject({ slotsToday: 0 });
    expect(await mailbox.stub.reserveSlot({ ...idsOf(mailbox), key: "msg-2" })).toMatchObject({
      ok: true,
      at: clock.now(),
    });
  });

  it("AC-F021-2 a workspace's own daily cap is respected", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = untrackedMailbox(workspaceId);
    nextMorning();
    const policy = { dailyCap: 1 };
    expect(await mailbox.stub.reserveSlot({ ...idsOf(mailbox), key: "a", policy })).toMatchObject({
      ok: true,
      dailyCap: 1,
    });
    expect(await mailbox.stub.reserveSlot({ ...idsOf(mailbox), key: "b", policy })).toMatchObject({
      ok: false,
      reason: "daily_cap",
    });
  });

  it("AC-F021-1 AC-F021-2 no slot while the mailbox needs reconnecting, or once the coordinator is stopped", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connect(workspaceId, await providerApp(workspaceId));
    refresher.answers.push({ kind: "invalid_grant" });
    clock.advance(MS_PER_HOUR);
    await fireAlarm(mailbox);
    expect(await mailbox.stub.reserveSlot({ ...idsOf(mailbox), key: "a" })).toEqual({
      ok: false,
      reason: "reconnect_needed",
    });

    const smtp = untrackedMailbox(workspaceId);
    await smtp.stub.startSync(idsOf(smtp));
    await smtp.stub.stop({ correlationId: newId("cor"), causationId: null });
    expect(await smtp.stub.reserveSlot({ ...idsOf(smtp), key: "a" })).toEqual({
      ok: false,
      reason: "stopped",
    });
  });

  it("T-027 a mailbox's coordinator refuses another workspace's slot", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const other = await provisionedWorkspace();
    const mailbox = untrackedMailbox(workspaceId);
    await mailbox.stub.reserveSlot({ ...idsOf(mailbox), key: "a" });
    const refused = await runInDurableObject(mailbox.stub, (instance) =>
      instance.reserveSlot({ ...idsOf(mailbox), workspaceId: other.workspaceId, key: "b" }).then(
        () => null,
        (error: unknown) => error,
      ),
    );
    expect(refused).toMatchObject({ code: "resource.conflict" });
  });
});

describe("bounce pause", () => {
  it("AC-F021-3 bounces above BOUNCE_PAUSE_RATE pause the mailbox and commit mailbox.paused for its owner, once", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = untrackedMailbox(workspaceId);
    nextMorning();
    const sends = RAMP_START_PER_DAY;
    for (let index = 0; index < sends; index += 1)
      clock.set(
        slotTime(await mailbox.stub.reserveSlot({ ...idsOf(mailbox), key: `msg-${index}` })),
      );
    clock.advance(MS_PER_SECOND);

    const correlationId = newId("cor");
    const causationId = newId("evt");
    const status = await mailbox.stub.recordBounce({
      ...idsOf(mailbox),
      key: "msg-0",
      policy: { bouncePauseMin: 1 },
      correlationId,
      causationId,
    });
    expect(1 / sends).toBeGreaterThan(BOUNCE_PAUSE_RATE);
    expect(status).toMatchObject({
      paused: true,
      pausedAt: clock.now(),
      bounces: { sent: sends, bounced: 1 },
    });
    await mailbox.stub.recordBounce({
      ...idsOf(mailbox),
      key: "msg-1",
      correlationId: newId("cor"),
    });

    const events = await eventsOf(workspaceId, mailbox.mailboxId);
    expect(events.map((event) => [event.type, event.payload])).toEqual([
      ["mailbox.paused", { mailboxId: mailbox.mailboxId, reason: "bounce_rate" }],
    ]);
    expect(events[0]).toMatchObject({
      workspaceId,
      correlationId,
      causationId,
      actor: "mailbox_coordinator",
      subject: `mailbox:${mailbox.mailboxId}`,
    });
    expect(queues.all().some((event) => event.id === events[0]?.id)).toBe(true);
    expect(await mailbox.stub.reserveSlot({ ...idsOf(mailbox), key: "next" })).toEqual({
      ok: false,
      reason: "paused",
    });
  });

  it("AC-F021-3 a person resumes the mailbox: mailbox.resumed, slots again, and the bounce window starts over", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = untrackedMailbox(workspaceId);
    nextMorning();
    await mailbox.stub.reserveSlot({ ...idsOf(mailbox), key: "msg-0" });
    await mailbox.stub.recordBounce({
      ...idsOf(mailbox),
      key: "msg-0",
      policy: { bouncePauseMin: 1 },
      correlationId: newId("cor"),
    });
    clock.advance(MS_PER_HOUR);

    const correlationId = newId("cor");
    expect(await mailbox.stub.resumeSends({ correlationId })).toMatchObject({
      paused: false,
      bounces: { sent: 0, bounced: 0 },
    });
    expect(await mailbox.stub.resumeSends({ correlationId: newId("cor") })).toMatchObject({
      paused: false,
    });
    const events = await eventsOf(workspaceId, mailbox.mailboxId);
    expect(events.map((event) => [event.type, event.payload])).toEqual([
      ["mailbox.paused", { mailboxId: mailbox.mailboxId, reason: "bounce_rate" }],
      ["mailbox.resumed", { mailboxId: mailbox.mailboxId, reason: "manual" }],
    ]);
    expect(events[1]?.correlationId).toBe(correlationId);
    expect(await mailbox.stub.reserveSlot({ ...idsOf(mailbox), key: "msg-1" })).toMatchObject({
      ok: true,
    });
  });

  it("CR-168 a person pauses a mailbox that never sent: no slots, replies included, until resumed", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = untrackedMailbox(workspaceId);
    nextMorning();
    const correlationId = newId("cor");
    const ask = { ...idsOf(mailbox), correlationId };
    expect(await mailbox.stub.pauseSends(ask)).toMatchObject({
      paused: true,
      pausedAt: clock.now(),
      pausedFor: "manual",
    });
    await mailbox.stub.pauseSends(ask);
    for (const priority of ["cold", "reply"] as const)
      expect(
        await mailbox.stub.reserveSlot({ ...idsOf(mailbox), key: priority, priority }),
      ).toEqual({ ok: false, reason: "paused" });
    expect(await mailbox.stub.resumeSends({ correlationId })).toMatchObject({
      paused: false,
      pausedFor: null,
    });
    expect(await mailbox.stub.reserveSlot({ ...idsOf(mailbox), key: "cold" })).toMatchObject({
      ok: true,
    });
    const events = await eventsOf(workspaceId, mailbox.mailboxId);
    expect(events.map((event) => [event.type, event.version, event.payload])).toEqual([
      ["mailbox.paused", 2, { mailboxId: mailbox.mailboxId, reason: "manual" }],
      ["mailbox.resumed", 1, { mailboxId: mailbox.mailboxId, reason: "manual" }],
    ]);
  });
});
