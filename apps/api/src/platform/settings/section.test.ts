// T-012: settings sections and the section registry (AC-F010-1), and the
// limit arithmetic of workspace overrides (AC-F010-3).
import { DAILY_CAP_WARMED } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { outreachSection, platformSection, testSections } from "./fixtures/sections.ts";
import { createSettingsRegistry, settingsSections } from "./registry.ts";
import { defineSettingsSection, limitBreaches, withinLimits } from "./section.ts";

function thrown(run: () => unknown): AppError | null {
  try {
    run();
  } catch (error) {
    return error instanceof AppError ? error : null;
  }
  return null;
}

const schema = z.strictObject({ volume: z.number(), label: z.string() });
const base = {
  key: "example",
  scope: "workspace" as const,
  description: "Example.",
  schema,
  defaults: { volume: 3, label: "x" },
};

describe("settings sections", () => {
  it("AC-F010-1 each section has a zod schema, a scope and a default", () => {
    expect(outreachSection).toMatchObject({
      key: "test_outreach",
      scope: "workspace",
      defaults: { dailySends: DAILY_CAP_WARMED, signOff: "Best" },
      limits: { dailySends: "atMost", firstEmailWords: "atMost" },
      privateFields: ["notes"],
    });
    expect(outreachSection.schema.safeParse(outreachSection.defaults).success).toBe(true);
    expect(platformSection).toMatchObject({ scope: "instance", limits: {}, privateFields: [] });
    expect(Object.isFrozen(outreachSection.defaults)).toBe(true);
    // The defaults are stored as the schema reads them.
    const trimmed = defineSettingsSection({
      ...base,
      schema: z.strictObject({ volume: z.number(), label: z.string().trim() }),
      defaults: { volume: 3, label: "  x  " },
    });
    expect(trimmed.defaults.label).toBe("x");
  });

  it("AC-F010-1 refuses a section without a valid key, scope, description or default", () => {
    const cases: [unknown, string][] = [
      [{ ...base, key: "Bad-Key" }, "key is not snake_case"],
      [{ ...base, scope: "team" }, "scope is not instance or workspace"],
      [{ ...base, description: " " }, "description is empty"],
      [{ ...base, defaults: { volume: "3", label: "x" } }, "defaults do not match the schema"],
      [
        { ...base, scope: "instance", limits: { volume: "atMost" } },
        "only workspace sections have limits",
      ],
      [{ ...base, limits: { label: "atMost" } }, "limit label is not a number field"],
      [{ ...base, privateFields: ["secret"] }, "private field secret is not in the defaults"],
    ];
    for (const [input, reason] of cases) {
      const error = thrown(() => defineSettingsSection(input as typeof base));
      expect(error?.code).toBe("setting.invalid_section");
      expect(error?.details["reason"]).toBe(reason);
    }
  });
});

describe("the section registry", () => {
  it("AC-F010-1 finds sections by key, refuses one twice and answers 404 for an unknown key", () => {
    const registry = testSections();
    expect(registry.get("test_platform")).toBe(platformSection);
    expect(registry.list().map((section) => section.key)).toEqual([
      "test_outreach",
      "test_platform",
    ]);
    expect(thrown(() => registry.define(outreachSection))?.details).toMatchObject({
      reason: "already registered",
    });
    const missing = thrown(() => registry.get("nope"));
    expect(missing?.code).toBe("setting.unknown_section");
    expect(missing?.status).toBe(404);
    expect(createSettingsRegistry().list()).toEqual([]);
  });

  it("AC-F010-1 every section of the Worker is well formed", () => {
    for (const section of settingsSections.list()) {
      expect(section.schema.safeParse(section.defaults).success).toBe(true);
      expect(["instance", "workspace"]).toContain(section.scope);
    }
  });
});

describe("instance limits", () => {
  const instance = { ...outreachSection.defaults, dailySends: 20, firstEmailWords: 80 };

  it("AC-F010-3 names the fields an override takes past the instance's value", () => {
    expect(limitBreaches(outreachSection, { ...instance, dailySends: 21 }, instance)).toEqual([
      "dailySends",
    ]);
    expect(limitBreaches(outreachSection, { ...instance, dailySends: 20 }, instance)).toEqual([]);
    const floor = defineSettingsSection({ ...base, limits: { volume: "atLeast" } });
    expect(limitBreaches(floor, { volume: 2, label: "x" }, { volume: 3, label: "x" })).toEqual([
      "volume",
    ]);
  });

  it("AC-F010-3 brings an override back within limits the instance tightened later", () => {
    const override = { ...instance, dailySends: 50, signOff: "Cheers" };
    expect(withinLimits(outreachSection, override, instance)).toEqual({
      ...override,
      dailySends: 20,
    });
  });
});
