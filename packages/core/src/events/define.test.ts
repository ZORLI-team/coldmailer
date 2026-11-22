import { z } from "zod";
import { describe, expect, it } from "vitest";
import { idSchema } from "../ids/index.ts";
import {
  defineEvent,
  EVENT_TOPICS,
  findEvent,
  getEvent,
  isRegistered,
  latestEventVersion,
  listEvents,
} from "./index.ts";

/** What `run` threw, for matching nested fields. */
function thrownBy(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  return undefined;
}

const pinged = defineEvent("test_probe.pinged", 1, z.strictObject({ probeId: idSchema("evt") }));

describe("defineEvent", () => {
  it("registers a type and version with its payload schema and topic", () => {
    const sent = defineEvent("test_probe.sent", 1, z.object({ count: z.number() }), {
      topic: "send",
    });
    expect(sent).toMatchObject({ type: "test_probe.sent", version: 1, topic: "send" });
    expect(Object.isFrozen(sent)).toBe(true);
    expect(pinged.topic).toBe("system");
    expect(isRegistered(sent)).toBe(true);
    expect(EVENT_TOPICS).toEqual([
      "mail",
      "ai",
      "send",
      "research",
      "tracking",
      "delivery",
      "system",
    ]);
  });

  it("refuses a name that is not noun.past_tense_verb in snake_case", () => {
    for (const type of ["TestProbe.Sent", "probe", "probe.sent.twice", "probe-x.sent", ".sent"])
      expect(() => defineEvent(type, 1, z.object({}))).toThrow(
        expect.objectContaining({ code: "event.invalid_definition" }),
      );
  });

  it("refuses a version that is not a positive integer, or registered twice", () => {
    for (const version of [0, -1, 1.5])
      expect(() => defineEvent("test_probe.versioned", version, z.object({}))).toThrow(
        expect.objectContaining({ code: "event.invalid_definition" }),
      );
    expect(thrownBy(() => defineEvent("test_probe.pinged", 1, z.object({})))).toMatchObject({
      code: "event.invalid_definition",
      details: { reason: "already registered" },
    });
  });

  it("CL-EVENT-05 adds a changed payload as the next version and keeps the old one", () => {
    expect(() => defineEvent("test_probe.skipped", 2, z.object({}))).toThrow(
      expect.objectContaining({ code: "event.invalid_definition" }),
    );
    const v2 = defineEvent(
      "test_probe.pinged",
      2,
      z.strictObject({ probeId: idSchema("evt"), attempt: z.number() }),
    );
    expect(latestEventVersion("test_probe.pinged")).toBe(2);
    expect(findEvent("test_probe.pinged")).toBe(v2);
    expect(findEvent("test_probe.pinged", 1)).toBe(pinged);
    expect(getEvent("test_probe.pinged", 2)).toBe(v2);
  });

  it("CL-EVENT-02 refuses a payload that is not an object or carries content", () => {
    expect(() =>
      defineEvent("test_probe.listed", 1, z.array(z.string()) as unknown as z.ZodObject),
    ).toThrow(expect.objectContaining({ code: "event.invalid_definition" }));
    for (const field of ["body", "bodyHtml", "html", "snippet"])
      expect(
        thrownBy(() =>
          defineEvent(
            "test_probe.leaked",
            1,
            z.object({ messageId: z.string(), [field]: z.string() }),
          ),
        ),
      ).toMatchObject({
        code: "event.invalid_definition",
        details: { reason: `payload carries content: ${field}` },
      });
  });

  it("refuses a topic that is not one of the queues", () => {
    expect(() =>
      defineEvent("test_probe.routed", 1, z.object({}), { topic: "email" as "mail" }),
    ).toThrow(expect.objectContaining({ code: "event.invalid_definition" }));
  });

  it("finds nothing for an unregistered type, and getEvent throws", () => {
    expect(findEvent("test_probe.unknown")).toBeUndefined();
    expect(findEvent("test_probe.pinged", 9)).toBeUndefined();
    expect(latestEventVersion("test_probe.unknown")).toBeUndefined();
    expect(() => getEvent("test_probe.unknown")).toThrow(
      expect.objectContaining({ code: "event.unregistered_type", kind: "permanent" }),
    );
    expect(isRegistered({ ...pinged })).toBe(false);
  });

  it("lists every definition by type and version", () => {
    const listed = listEvents().filter((each) => each.type === "test_probe.pinged");
    expect(listed.map((each) => each.version)).toEqual([1, 2]);
    const all = listEvents();
    all.slice(1).forEach((each, index) => {
      const before = all[index];
      expect(before).toBeDefined();
      if (before === undefined) return;
      const order = before.type.localeCompare(each.type) || before.version - each.version;
      expect(order).toBeLessThan(0);
    });
  });
});
