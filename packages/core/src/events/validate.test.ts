import { z } from "zod";
import { describe, expect, it } from "vitest";
import { CORE_ERRORS } from "../errors/index.ts";
import { createIdFactory, idTime, isId, newId } from "../ids/index.ts";
import {
  causedBy,
  createEvent,
  defineEvent,
  EVENT_CATALOG,
  parseEvent,
  validateEvent,
  type EventInput,
} from "./index.ts";

const NOW = Date.UTC(2026, 10, 15, 9, 30);
const WS = newId("ws");

function settingChanged(overrides: Partial<EventInput> = {}): EventInput {
  return {
    id: newId("evt"),
    type: "setting.changed",
    version: 1,
    occurredAt: NOW,
    workspaceId: WS,
    correlationId: newId("cor"),
    payload: { scope: "workspace", section: "inbox", version: 2 },
    ...overrides,
  };
}

describe("parseEvent and validateEvent", () => {
  it("AC-F005-5 accepts a registered type with a valid payload", () => {
    const input = settingChanged({ occurredAt: "2026-11-15T09:30:00Z" });
    const event = parseEvent(input);
    expect(event).toMatchObject({
      type: "setting.changed",
      version: 1,
      occurredAt: NOW,
      workspaceId: WS,
      subject: null,
      actor: null,
      causationId: null,
      payload: { scope: "workspace", section: "inbox", version: 2 },
    });
    expect(Object.isFrozen(event)).toBe(true);
    expect(() => {
      validateEvent(input);
    }).not.toThrow();
  });

  it("AC-F005-5 throws for an unregistered event type or version", () => {
    for (const input of [
      settingChanged({ type: "setting.renamed" }),
      settingChanged({ version: 2 }),
    ])
      expect(() => {
        validateEvent(input);
      }).toThrow(expect.objectContaining({ code: "event.unregistered_type", kind: "permanent" }));
  });

  it("AC-F005-5 throws for a payload that fails its schema, naming paths but not values", () => {
    const bad = settingChanged({
      payload: { scope: "galaxy", section: "inbox", version: 2, body: "Hi jane.doe@acme.com" },
    });
    let thrown: unknown;
    try {
      validateEvent(bad);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toMatchObject({
      code: "event.invalid_payload",
      details: { type: "setting.changed", version: 1 },
    });
    expect(JSON.stringify(thrown)).not.toContain("jane");
    expect(JSON.stringify(thrown)).not.toContain("galaxy");
  });

  it("AC-F005-5 throws for an envelope that is not valid", () => {
    for (const input of [
      settingChanged({ id: newId("ws") }),
      settingChanged({ correlationId: "" }),
      settingChanged({ type: "Setting Changed" }),
      null,
    ])
      expect(() => {
        validateEvent(input);
      }).toThrow(expect.objectContaining({ code: "event.invalid_envelope" }));
  });

  it("reads every failure as poison when a consumer asks for it", () => {
    for (const input of [
      settingChanged({ type: "setting.renamed" }),
      settingChanged({ payload: {} }),
      "{",
    ])
      expect(() => parseEvent(input, { error: CORE_ERRORS.malformedMessage })).toThrow(
        expect.objectContaining({ code: "event.malformed_message", kind: "poison" }),
      );
  });

  it("CL-EVENT-05 still reads the old version after a new one is added", () => {
    defineEvent("test_rollout.started", 1, z.strictObject({ count: z.number() }));
    defineEvent(
      "test_rollout.started",
      2,
      z.strictObject({ count: z.number(), batch: z.string() }),
    );
    const base = { ...settingChanged(), type: "test_rollout.started" };
    expect(parseEvent({ ...base, version: 1, payload: { count: 1 } }).payload).toEqual({
      count: 1,
    });
    expect(parseEvent({ ...base, version: 2, payload: { count: 1, batch: "a" } }).version).toBe(2);
    expect(() => parseEvent({ ...base, version: 2, payload: { count: 1 } })).toThrow(
      expect.objectContaining({ code: "event.invalid_payload" }),
    );
  });
});

describe("createEvent and causedBy", () => {
  const ids = createIdFactory({ now: () => NOW });

  it("AC-F005-5 creates a valid event with a new evt_ id and the time now", () => {
    const correlationId = newId("cor");
    const event = createEvent(
      EVENT_CATALOG.workspaceProvisioned,
      { workspaceId: WS, correlationId, subject: WS, payload: { workspaceId: WS } },
      { newId: ids, now: () => NOW },
    );
    expect(isId(event.id, "evt")).toBe(true);
    expect(idTime(event.id)).toBe(NOW);
    expect(event).toMatchObject({
      type: "workspace.provisioned",
      version: 1,
      occurredAt: NOW,
      correlationId,
      payload: { workspaceId: WS },
    });
    expect(() => {
      validateEvent(event);
    }).not.toThrow();
  });

  it("AC-F005-5 refuses a bad payload and a definition that is not in the catalog", () => {
    expect(() =>
      createEvent(EVENT_CATALOG.workspaceArchived, {
        workspaceId: WS,
        correlationId: newId("cor"),
        payload: { workspaceId: "acme" },
      }),
    ).toThrow(expect.objectContaining({ code: "event.invalid_payload" }));
    const copy = { ...EVENT_CATALOG.workspaceArchived };
    expect(() =>
      createEvent(copy, {
        workspaceId: WS,
        correlationId: newId("cor"),
        payload: { workspaceId: WS },
      }),
    ).toThrow(expect.objectContaining({ code: "event.unregistered_type" }));
  });

  it("CL-EVENT-04 a follow-up event keeps the correlation id and names its cause", () => {
    const cause = createEvent(EVENT_CATALOG.deadLetterReplayed, {
      workspaceId: WS,
      correlationId: newId("cor"),
      payload: { eventId: newId("evt"), handler: "triage" },
    });
    const followUp = createEvent(EVENT_CATALOG.settingChanged, {
      ...causedBy(cause),
      payload: { scope: "workspace", section: "inbox", version: 3 },
    });
    expect(followUp.correlationId).toBe(cause.correlationId);
    expect(followUp.causationId).toBe(cause.id);
    expect(followUp.workspaceId).toBe(WS);
  });
});
