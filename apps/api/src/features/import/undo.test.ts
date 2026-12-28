// CR-247: an import is undone by archiving the companies it added; those in
// use stay, and so does everything another import added.
import { newId } from "@ce/core/ids";
import { auditLog, companyClaims, eq, imports } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  db,
  imported,
  member,
  provisionedWorkspace,
  send,
  useMailboxesApi,
  type As,
} from "./fixtures/imports.ts";

useMailboxesApi();

const domains = async (as: As, query: string) => {
  const response = await send("GET", `/v1/companies${query}`, as);
  expect(response.status).toBe(200);
  const { items } = await response.json<{ items: { id: string; domain: string }[] }>();
  return items;
};
const names = (items: { domain: string }[]) => items.map(({ domain }) => domain).sort();

async function twoImports() {
  const { workspaceId } = await provisionedWorkspace();
  const as = member(workspaceId);
  const kept = await imported(as, { source: "domains", domains: "before.example" });
  const wrong = await imported(as, { source: "domains", domains: "a.example b.example c.example" });
  return { workspaceId, as, kept, wrong };
}

describe("POST /v1/imports/{id}/undo", () => {
  it("CR-247 archives what the import added, once, and nothing else; the list can show one import's", async () => {
    const { workspaceId, as, wrong } = await twoImports();
    const added = await domains(as, `?importId=${wrong.id}`);
    expect(names(added)).toEqual(["a.example", "b.example", "c.example"]);
    const undo = () => send("POST", `/v1/imports/${wrong.id}/undo`, as);
    expect(await (await undo()).json()).toEqual({ archived: 3, left: 0, inUse: 0 });
    expect(await (await undo()).json()).toEqual({ archived: 0, left: 0, inUse: 0 });
    expect(names(await domains(as, ""))).toEqual(["before.example"]);
    // They are kept, and each can be restored.
    expect(await domains(as, `?archived=true&importId=${wrong.id}`)).toHaveLength(3);
    const [first] = added;
    expect((await send("POST", `/v1/companies/${first?.id ?? ""}/restore`, as)).status).toBe(200);
    expect(await domains(as, "")).toHaveLength(2);
    const log = await db()
      .forWorkspace(workspaceId)
      .select(auditLog, { where: eq(auditLog.action, "import.undone") });
    expect(log).toMatchObject([
      { actor: as.userId, subject: `import:${wrong.id}`, after: { companies: 3 } },
    ]);
  });

  it("CR-247 leaves a company a campaign holds, and counts it", async () => {
    const { workspaceId, as, wrong } = await twoImports();
    const [held] = await domains(as, `?importId=${wrong.id}`);
    if (held === undefined) throw new Error("the import added companies");
    const database = db();
    await database.batch([
      database.forWorkspace(workspaceId).insert(companyClaims, {
        companyDomain: held.domain,
        companyId: held.id,
        campaignId: newId("cmp"),
        claimedBy: as.userId,
      }),
    ]);
    const undone = await send("POST", `/v1/imports/${wrong.id}/undo`, as);
    expect(await undone.json()).toEqual({ archived: 2, left: 0, inUse: 1 });
    expect(names(await domains(as, `?importId=${wrong.id}`))).toEqual([held.domain]);
  });

  it("CR-247 waits for an import that is still running, and needs campaigns.launch", async () => {
    const { workspaceId, as, wrong } = await twoImports();
    const path = `/v1/imports/${wrong.id}/undo`;
    expect((await send("POST", path, { ...as, deny: "campaigns.launch" })).status).toBe(403);
    expect((await send("POST", `/v1/imports/${newId("cor")}/undo`, as)).status).toBe(404);
    await db()
      .forWorkspace(workspaceId)
      .update(imports, { status: "running" }, eq(imports.id, wrong.id));
    const refused = await send("POST", path, as);
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ error: { code: "import.still_running" } });
  });
});
