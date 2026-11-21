// D-024 (local end to end): the demo seed `pnpm dev` starts with grants the
// roles of docs/permissions.md, so a signed-in person can open every
// workspace screen. Fails when the doc gains a key the demo roles do not grant.
import { readFileSync } from "node:fs";
import BuildBase from "@buildbase/sdk";
import { describe, expect, it } from "vitest";
import { createFakeBuildBase } from "../src/buildbase/index.ts";
import { DEMO_ROLE_PERMISSIONS, seedDemo } from "../src/seed/index.ts";

const DOC = readFileSync(new URL("../../../docs/permissions.md", import.meta.url), "utf8");

/** Role (lower case) to the workspace keys marked Yes in "Keys the API checks". */
function documentedRoles(): Record<string, string[]> {
  const section = DOC.split("## Keys the API checks")[1]?.split("\n## ")[0] ?? "";
  const rows = section
    .split("\n")
    .filter((line) => line.startsWith("|") && !line.startsWith("| ---"))
    .map((line) =>
      line
        .slice(1, -1)
        .split("|")
        .map((cell) => cell.trim()),
    );
  const [header, ...body] = rows;
  if (!header) throw new Error("docs/permissions.md has no keys table");
  const roles: Record<string, string[]> = { admin: [], member: [], reviewer: [] };
  for (const row of body) {
    const key = /^`([a-z_.]+)`$/.exec(row[0] ?? "")?.[1];
    if (key === undefined || row[header.indexOf("Kind")] !== "workspace") continue;
    for (const role of Object.keys(roles))
      if (row[header.findIndex((cell) => cell.toLowerCase() === role)] === "Yes")
        roles[role]?.push(key);
  }
  return roles;
}

describe("the demo roles", () => {
  it("grant exactly the workspace keys docs/permissions.md marks Yes for each role", () => {
    const documented = documentedRoles();
    expect(documented["admin"]?.length).toBeGreaterThan(0);
    for (const [role, keys] of Object.entries(documented))
      expect([...(DEMO_ROLE_PERMISSIONS[role] ?? [])].sort(), role).toEqual(keys.sort());
    // BuildBase's defaults, granted as Member and Reviewer.
    expect(DEMO_ROLE_PERMISSIONS["editor"]).toEqual(DEMO_ROLE_PERMISSIONS["member"]);
    expect(DEMO_ROLE_PERMISSIONS["viewer"]).toEqual(DEMO_ROLE_PERMISSIONS["reviewer"]);
  });

  it("let the demo founder hold every documented key in the founder workspace", async () => {
    const fake = createFakeBuildBase();
    const [founder, team] = seedDemo(fake);
    if (!founder || !team) throw new Error("seedDemo made no workspaces");
    expect(founder.workspace.permissions).toEqual(DEMO_ROLE_PERMISSIONS);
    expect(team.workspace.permissions).toEqual(DEMO_ROLE_PERMISSIONS);
    const sdk = BuildBase({ serverUrl: fake.baseUrl, orgId: fake.config.orgId, fetch: fake.fetch });
    const session = sdk.withSession(fake.signIn(founder.owner._id));
    for (const key of documentedRoles()["admin"] ?? [])
      expect(
        await session.permissions.check(founder.workspace._id, founder.owner._id, key),
        key,
      ).toBe(true);
  });
});
