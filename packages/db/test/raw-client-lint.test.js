// @ts-check
// AC-F004-2: the repository's real lint configuration blocks the raw Drizzle
// client everywhere outside packages/db.
import { ESLint } from "eslint";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "..", "..", "..");
const eslint = new ESLint({
  cwd: root,
  overrideConfigFile: join(root, "packages/config/eslint.config.js"),
});

/**
 * @param {string} rel
 * @param {string} code
 */
async function restrictedImports(rel, code) {
  const [result] = await eslint.lintText(code, { filePath: join(root, rel) });
  return (result?.messages ?? []).filter((message) => message.ruleId === "ce/import-boundaries");
}

describe("raw Drizzle client", () => {
  it.each([
    ["apps/api/src/features/inbox/index.js", 'import { drizzle } from "drizzle-orm/d1";'],
    ["apps/api/src/features/inbox/index.js", 'import { sql } from "drizzle-orm";'],
    ["apps/api/src/platform/settings/registry.js", 'export { drizzle } from "drizzle-orm/d1";'],
    ["packages/testing/src/seed/index.js", 'import { drizzle } from "drizzle-orm/d1";'],
    ["packages/adapters/src/index.js", 'const { drizzle } = await import("drizzle-orm/d1");'],
  ])("AC-F004-2 lint blocks importing it in %s", async (rel, code) => {
    const messages = await restrictedImports(rel, code);
    expect(messages).toHaveLength(1);
    expect(messages[0]?.message).toMatch(/scoped repository in @ce\/db/);
  });

  it("AC-F004-2 lint allows it inside packages/db only", async () => {
    expect(
      await restrictedImports(
        "packages/db/src/repository/index.js",
        'import { drizzle } from "drizzle-orm/d1";',
      ),
    ).toEqual([]);
  });

  it("AC-F004-2 the API reaches D1 through @ce/db", async () => {
    expect(
      await restrictedImports(
        "apps/api/src/features/inbox/index.js",
        'import { createDatabase } from "@ce/db";',
      ),
    ).toEqual([]);
  });
});
