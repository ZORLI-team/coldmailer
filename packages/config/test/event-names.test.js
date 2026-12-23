// @ts-check
/**
 * The event log names every event in plain words (CR-176). The app may not
 * import the event catalog's values, so its own JSON is held equal to the
 * types `defineEvent` registers in packages/core here.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { repoRoot } from "./helpers.js";

const CORE = join(repoRoot, "packages/core/src");
const NAMES = "apps/app/src/routes/settings/events/components/event-names.json";

function registeredTypes() {
  const types = new Set();
  for (const file of readdirSync(CORE, { recursive: true, encoding: "utf8" })) {
    if (!file.endsWith(".ts") || file.endsWith(".test.ts")) continue;
    const source = readFileSync(join(CORE, file), "utf8");
    for (const [, type] of source.matchAll(/\bdefineEvent\(\s*"([a-z_.]+)"/g)) types.add(type);
  }
  return [...types].sort();
}

describe("the event log's names", () => {
  it("CR-176 say in words every event the catalog registers, and no other", () => {
    /** @type {Record<string, string>} */
    const names = JSON.parse(readFileSync(join(repoRoot, NAMES), "utf8"));
    expect(Object.keys(names).sort()).toEqual(registeredTypes());
    for (const name of Object.values(names)) expect(name.trim()).not.toBe("");
  });
});
