import { describe, expect, it } from "vitest";
import { newId } from "../ids/index.ts";
import {
  CONTENT_FIELD_NAMES,
  EVENT_CATALOG,
  EVENT_TYPE_PATTERN,
  findEvent,
  isRegistered,
} from "./index.ts";

/** F-005, F-006, F-010 and F-012 "Emits" lists. */
const PLATFORM_EVENTS = [
  "dead_letter.created",
  "dead_letter.replayed",
  "alert.raised",
  "setting.changed",
  "workspace.provisioned",
  "workspace.archived",
  "member.role_changed",
];

describe("the platform event catalog", () => {
  it("CL-EVENT-01 registers every platform event at version 1 with a zod schema", () => {
    const entries = Object.values(EVENT_CATALOG);
    expect(entries.map((each) => each.type)).toEqual(PLATFORM_EVENTS);
    for (const entry of entries) {
      expect(isRegistered(entry)).toBe(true);
      expect(findEvent(entry.type, 1)).toBe(entry);
      expect(entry.version).toBe(1);
      expect(entry.topic).toBe("system");
    }
  });

  it("CL-EVENT-02 names are noun.past_tense_verb and payloads carry ids, not content", () => {
    for (const entry of Object.values(EVENT_CATALOG)) {
      expect(entry.type).toMatch(EVENT_TYPE_PATTERN);
      expect(entry.type.split(".")[1]).toMatch(/ed$/);
      for (const field of Object.keys(entry.schema.shape))
        expect(CONTENT_FIELD_NAMES).not.toContain(field);
    }
  });

  it("CL-EVENT-02 payloads are strict: an extra field (such as a body) is refused", () => {
    const payload = { workspaceId: newId("ws") };
    expect(EVENT_CATALOG.workspaceProvisioned.schema.safeParse(payload).success).toBe(true);
    expect(
      EVENT_CATALOG.workspaceProvisioned.schema.safeParse({ ...payload, note: "hello" }).success,
    ).toBe(false);
  });

  it("accepts a valid payload for each platform event", () => {
    const evt = newId("evt");
    const valid = {
      deadLetterCreated: {
        eventId: evt,
        eventType: "message.received",
        handler: "triage",
        errorCode: "dependency.unavailable",
        attempts: 5,
      },
      deadLetterReplayed: { eventId: evt, handler: "triage" },
      alertRaised: { alert: "queue_lag", topic: "mail", count: 120, minutes: 12 },
      settingChanged: { scope: "workspace", section: "inbox", version: 3 },
      workspaceProvisioned: { workspaceId: newId("ws") },
      workspaceArchived: { workspaceId: newId("ws") },
      memberRoleChanged: { userId: newId("usr"), role: "admin", previousRole: null },
    } satisfies Record<keyof typeof EVENT_CATALOG, Record<string, unknown>>;
    for (const [key, payload] of Object.entries(valid))
      expect(
        EVENT_CATALOG[key as keyof typeof EVENT_CATALOG].schema.safeParse(payload).success,
      ).toBe(true);
    expect(
      EVENT_CATALOG.alertRaised.schema.safeParse({ ...valid.alertRaised, topic: "email" }).success,
    ).toBe(false);
    expect(
      EVENT_CATALOG.memberRoleChanged.schema.safeParse({
        ...valid.memberRoleChanged,
        userId: newId("ws"),
      }).success,
    ).toBe(false);
  });
});
