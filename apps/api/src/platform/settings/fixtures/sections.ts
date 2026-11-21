/** Test-only settings sections: one per workspace with instance limits, one instance-wide. */
import { DAILY_CAP_WARMED, FIRST_EMAIL_MAX_WORDS } from "@ce/core/constants";
import { z } from "zod";
import { createSettingsRegistry, type SettingsRegistry } from "../registry.ts";
import { defineSettingsSection } from "../section.ts";

export const outreachSection = defineSettingsSection({
  key: "test_outreach",
  scope: "workspace",
  description: "Test section: outreach volume, bounded by the instance.",
  schema: z.strictObject({
    dailySends: z.number().int().positive(),
    firstEmailWords: z.number().int().positive(),
    signOff: z.string(),
    notes: z.string(),
  }),
  defaults: {
    dailySends: DAILY_CAP_WARMED,
    firstEmailWords: FIRST_EMAIL_MAX_WORDS,
    signOff: "Best",
    notes: "",
  },
  limits: { dailySends: "atMost", firstEmailWords: "atMost" },
  privateFields: ["notes"],
});

export const platformSection = defineSettingsSection({
  key: "test_platform",
  scope: "instance",
  description: "Test section: instance-wide switches.",
  schema: z.strictObject({ maintenance: z.boolean(), banner: z.string() }),
  defaults: { maintenance: false, banner: "" },
});

export function testSections(): SettingsRegistry {
  return createSettingsRegistry().define(outreachSection).define(platformSection);
}

/** Adds the test sections to `registry` once (the route tests use the Worker's own). */
export function defineTestSections(registry: SettingsRegistry): void {
  for (const section of [outreachSection, platformSection])
    if (!registry.has(section.key)) registry.define(section);
}
