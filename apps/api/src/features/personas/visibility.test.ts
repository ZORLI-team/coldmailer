// T-044: who sees a persona (AC-F034-4): a personal one only its owner,
// admins included; a shared one everyone in the workspace; never another
// workspace. Sharing goes through the ownership routes (F-013).
import { createDatabase, eq, personas } from "@ce/db";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import {
  CONTENT,
  created,
  member,
  provisionedWorkspace,
  send,
  share,
  usePersonas,
} from "./fixtures/personas.ts";

usePersonas();

const ids = async (response: Response) =>
  (await response.json<{ items: { id: string }[] }>()).items.map((item) => item.id);

describe("persona visibility", () => {
  it("AC-F034-4 a personal persona is visible only to its owner unless shared", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const owner = member(workspaceId);
    const colleague = member(workspaceId);
    const persona = await created(owner);
    expect(persona).toMatchObject({ scope: "personal", mine: true });

    expect(await ids(await send("GET", "/v1/personas", colleague))).toEqual([]);
    expect((await send("GET", `/v1/personas/${persona.id}`, colleague)).status).toBe(404);
    const edit = { ...CONTENT, version: 1 };
    expect((await send("PUT", `/v1/personas/${persona.id}`, colleague, edit)).status).toBe(404);
    expect(await ids(await send("GET", "/v1/personas", owner))).toEqual([persona.id]);

    expect(await share(owner, persona.id, "shared")).toMatchObject({ scope: "shared" });
    expect(await ids(await send("GET", "/v1/personas", colleague))).toEqual([persona.id]);
    const read = await send("GET", `/v1/personas/${persona.id}`, colleague);
    expect(await read.json()).toMatchObject({ scope: "shared", mine: false });
    const saved = await send("PUT", `/v1/personas/${persona.id}`, colleague, edit);
    expect(saved.status).toBe(200);
    expect(await saved.json()).toMatchObject({ version: 2, savedBy: colleague.userId });

    expect(await share(owner, persona.id, "personal")).toMatchObject({ scope: "personal" });
    expect((await send("GET", `/v1/personas/${persona.id}`, colleague)).status).toBe(404);
    expect((await send("GET", `/v1/personas/${persona.id}`, owner)).status).toBe(200);
  });

  it("AC-F034-4 a persona created shared is seen by the whole workspace and by no other", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const owner = member(workspaceId);
    const mine = await created(owner);
    const team = await created(owner, { ...CONTENT, name: "Bookkeeping firms", scope: "shared" });
    const colleague = member(workspaceId);
    const theirs = await created(colleague, { ...CONTENT, name: "Founder-led studios" });
    expect(await ids(await send("GET", "/v1/personas", colleague))).toEqual([team.id, theirs.id]);
    expect(await ids(await send("GET", "/v1/personas", owner))).toEqual([mine.id, team.id]);

    const other = member((await provisionedWorkspace()).workspaceId);
    expect(await ids(await send("GET", "/v1/personas", other))).toEqual([]);
    expect((await send("GET", `/v1/personas/${team.id}`, other)).status).toBe(404);
  });

  it("CR-209 a page is full while more follow, whatever was archived", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const owner = member(workspaceId);
    const [first, archived, last] = [
      await created(owner),
      await created(owner),
      await created(owner),
    ];
    await createDatabase(env.DB)
      .forWorkspace(workspaceId)
      .update(personas, { archivedAt: 1 }, eq(personas.id, archived.id));
    const page = async (query: string) =>
      await (
        await send("GET", `/v1/personas?limit=1${query}`, owner)
      ).json<{ items: { id: string }[]; next: string | null; nextCursor: string | null }>();
    const one = await page("");
    expect(one).toMatchObject({ items: [{ id: first.id }], next: first.id });
    const rest = { items: [{ id: last.id }], next: null, nextCursor: null };
    expect(await page(`&cursor=${String(one.nextCursor)}`)).toMatchObject(rest);
    expect(await page(`&after=${first.id}`)).toMatchObject(rest);
    expect((await page("&archived=true")).items).toMatchObject([{ id: archived.id }]);
  });

  it("AC-F034-4 only the owner may share or un-share a persona", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const owner = member(workspaceId);
    const persona = await created(owner, { ...CONTENT, scope: "shared" });
    const colleague = member(workspaceId);
    await expect(share(colleague, persona.id, "personal")).rejects.toMatchObject({
      code: "ownership.not_owner",
    });
  });
});
