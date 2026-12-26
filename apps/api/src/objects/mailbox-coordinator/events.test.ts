// T-022: the coordinator's events are registered with strict, id-only
// payloads (CL-EVENT-01, CL-EVENT-02), and no token or client secret reaches
// a log line, an event or the audit log (CL-SEC-02).
import { findEvent, isRegistered } from "@ce/core/events";
import { newId } from "@ce/core/ids";
import { MS_PER_HOUR } from "@ce/core/time";
import { describe, expect, it } from "vitest";
import { COORDINATOR_EVENTS } from "./events.ts";
import {
  clock,
  connect,
  eventsOf,
  FAKE_CLIENT_SECRET,
  fireAlarm,
  logs,
  provisionedWorkspace,
  providerApp,
  refreshed,
  refresher,
  secretsOf,
  useCoordinator,
} from "./fixtures/coordinator.ts";

useCoordinator();

describe("coordinator events", () => {
  it("CL-EVENT-01 CL-EVENT-02 registers the coordinator's events with strict id-only payloads", () => {
    const mailboxId = newId("mbx");
    const providerAppId = newId("app");
    const examples = {
      [COORDINATOR_EVENTS.refreshed]: {
        mailboxId,
        providerAppId,
        expiresAt: 1,
        refreshTokenRotated: false,
      },
      [COORDINATOR_EVENTS.refreshFailed]: {
        mailboxId,
        providerAppId,
        reason: "timeout",
        failures: 1,
      },
      [COORDINATOR_EVENTS.revoked]: { mailboxId, providerAppId, reason: "invalid_grant" },
      [COORDINATOR_EVENTS.healthChanged]: {
        mailboxId,
        health: "degraded",
        previousHealth: "healthy",
      },
      [COORDINATOR_EVENTS.paused]: { mailboxId, reason: "reconnect_needed" },
      [COORDINATOR_EVENTS.resumed]: { mailboxId, reason: "reconnected" },
    };
    for (const [type, payload] of Object.entries(examples)) {
      const definition = findEvent(type, 1);
      expect(definition, type).toBeDefined();
      if (definition === undefined) continue;
      expect(isRegistered(definition)).toBe(true);
      expect(definition.topic).toBe("mail");
      expect(definition.schema.safeParse(payload).success, type).toBe(true);
      expect(definition.schema.safeParse({ ...payload, accessToken: "x" }).success).toBe(false);
      expect(definition.schema.safeParse({ ...payload, mailboxId: newId("ws") }).success).toBe(
        false,
      );
    }
  });

  it("CL-SEC-02 no token or client secret reaches a log line, an event or the audit log", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connect(workspaceId, await providerApp(workspaceId));
    clock.advance(MS_PER_HOUR);
    refresher.answers.push(
      new Error("fake-refresh-token-0 was refused"),
      refreshed("fake-access-token-1", "fake-refresh-token-1"),
      { kind: "invalid_grant" },
    );
    await fireAlarm(mailbox);
    await fireAlarm(mailbox);
    await mailbox.stub.accessToken({ rejected: true });

    const secrets = [
      FAKE_CLIENT_SECRET,
      "fake-access-token-0",
      "fake-access-token-1",
      "fake-refresh-token-0",
      "fake-refresh-token-1",
    ];
    const { audit, entries } = await secretsOf(workspaceId);
    const written = JSON.stringify({
      logs,
      events: await eventsOf(workspaceId, mailbox.mailboxId),
      audit,
      entries: entries.map(({ name, last4 }) => ({ name, last4 })),
    });
    expect(logs.some((line) => line.includes("token refresh could not be attempted"))).toBe(true);
    for (const secret of secrets) expect(written).not.toContain(secret);
    expect(
      audit.filter((row) => row.actor === "mailbox_coordinator").map((row) => row.action),
    ).toEqual(["secret.replaced", "secret.replaced"]);
  });
});
