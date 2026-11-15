import { describe, expect, expectTypeOf, it } from "vitest";
import * as constants from "./index.ts";
import { POLICY_CONSTANTS, type Measured } from "./index.ts";

interface Row {
  name: string;
  value: unknown;
  unit: string;
  scope: string;
}

/** A table row: | `NAME` | `value` | unit | scope | meaning | */
const ROW = /^\|\s*`([A-Z][A-Z0-9_]*)`\s*\|\s*`([^`]+)`\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|/;

function documentedConstants(markdown: string): Row[] {
  const rows: Row[] = [];
  for (const line of markdown.split("\n")) {
    const match = ROW.exec(line);
    if (!match) continue;
    const [, name = "", value = "", unit = "", scope = ""] = match;
    rows.push({ name, value: JSON.parse(value) as unknown, unit, scope });
  }
  return rows;
}

const CONSTANTS_DOC = "../../../../docs/plan/CONSTANTS.md";
const docs = import.meta.glob<string>("../../../../docs/plan/CONSTANTS.md", {
  query: "?raw",
  import: "default",
  eager: true,
});
const documented = documentedConstants(docs[CONSTANTS_DOC] ?? "");
const exportedValues = Object.fromEntries(
  Object.entries(constants).filter(
    ([name]) => /^[A-Z][A-Z0-9_]*$/.test(name) && name !== "POLICY_CONSTANTS",
  ),
);

describe("@ce/core/constants", () => {
  it("reads the documented table", () => {
    expect(documented.length).toBeGreaterThan(50);
    expect(new Set(documented.map((row) => row.name)).size).toBe(documented.length);
  });

  it("AC-F003-1 exports every value in docs/plan/CONSTANTS.md, and nothing else", () => {
    const expected = Object.fromEntries(documented.map((row) => [row.name, row.value]));
    expect(exportedValues).toEqual(expected);
  });

  it("AC-F003-1 records each constant's documented unit and scope, in the documented order", () => {
    const recorded = Object.entries(POLICY_CONSTANTS).map(([name, entry]) => ({
      name,
      value: entry.value,
      unit: entry.unit,
      scope: entry.scope,
    }));
    expect(recorded).toEqual(documented);
  });

  it("AC-F003-1 carries the unit in each constant's name or type", () => {
    expectTypeOf(constants.DAILY_CAP_WARMED).toEqualTypeOf<Measured<"emails/day">>();
    expectTypeOf(constants.BOUNCE_PAUSE_RATE).toEqualTypeOf<Measured<"ratio">>();
    expectTypeOf(constants.SEND_WINDOW_START).toEqualTypeOf<Measured<"local time", string>>();
    expectTypeOf(constants.SEND_WINDOW_DAYS).toEqualTypeOf<Measured<"days", readonly string[]>>();
    expectTypeOf(constants.RETRY_DELAYS_SECONDS).toEqualTypeOf<
      Measured<"seconds", readonly number[]>
    >();
    expectTypeOf(constants.DAILY_CAP_WARMED).not.toEqualTypeOf<Measured<"seconds">>();
    // Measured values are still numbers to arithmetic and comparisons.
    expectTypeOf(constants.OUTBOX_SWEEP_SECONDS * 2).toEqualTypeOf<number>();
    expectTypeOf<
      Parameters<typeof constants.SEND_WINDOW_DAYS.includes>[0]
    >().toEqualTypeOf<string>();
  });

  it("AC-F003-1 cannot be changed at runtime", () => {
    expect(Object.isFrozen(constants.RETRY_DELAYS_SECONDS)).toBe(true);
    expect(Object.isFrozen(constants.SEND_WINDOW_DAYS)).toBe(true);
  });
});
