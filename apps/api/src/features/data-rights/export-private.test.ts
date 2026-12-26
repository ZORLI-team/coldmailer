// CR-139 (AC-F013-4): the workspace export leaves other members' private
// mailbox content out; the requester's own private mailbox stays whole.
import { eq, resourceScopes, workspaceTables } from "@ce/db";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { db } from "../mailboxes/fixtures/mailboxes-api.ts";
import {
  eventsOf,
  exported,
  member,
  provisionedWorkspace,
  send,
  unzip,
  useDataRights,
} from "./fixtures/data-rights.ts";
import { seededCompany, seededPerson } from "./fixtures/people.ts";
import { MAILBOX } from "./fixtures/rows.ts";
import { NO_PRIVATE_CONTENT, PRIVATE_CONTENT_COLUMNS } from "./export-private.ts";

useDataRights();

type Row = Record<string, unknown>;

async function exportOf(
  workspaceId: Parameters<typeof eventsOf>[0],
  as: ReturnType<typeof member>,
) {
  const { id } = await (await send("POST", "/v1/exports", as)).json<{ id: string }>();
  const event = (await eventsOf(workspaceId, "export.requested")).find((each) => each.id === id);
  if (event === undefined) throw new Error("no export.requested");
  await exported(event);
  const object = await env.BLOBS.get(`exports/${workspaceId}/${id}.zip`);
  const files = await unzip(new Uint8Array((await object?.arrayBuffer()) ?? new ArrayBuffer(0)));
  return (table: string): Row[] =>
    (files.get(`tables/${table}.jsonl`) ?? "")
      .split("\n")
      .filter((line) => line.length > 0)
      .map((line) => JSON.parse(line) as Row);
}

describe("private mailboxes in the workspace export", () => {
  it("CR-139 AC-F013-4 leaves another member's private mailbox content out, and keeps the requester's own", async () => {
    const { workspaceId } = await provisionedWorkspace();
    await seededPerson(workspaceId, await seededCompany(workspaceId), "Dana Okafor");
    const as = member(workspaceId);
    const database = db();
    const scoped = database.forWorkspace(workspaceId);
    await database.batch([
      scoped.insert(resourceScopes, {
        resourceType: "mailbox",
        resourceId: MAILBOX.id,
        ownerId: "usr_someone_else",
        scope: "personal",
      }),
    ]);

    const hidden = await exportOf(workspaceId, as);
    expect(hidden("messages")).toHaveLength(2);
    for (const row of hidden("messages"))
      expect(row).toMatchObject({ subject: null, addresses: null });
    expect(hidden("threads").map((row) => row["subject"])).toEqual([null]);
    expect(hidden("draft_versions").every((row) => row["body"] === null)).toBe(true);
    expect(JSON.stringify(hidden("inbox_search_documents"))).not.toContain("Pricing?");
    // CR-185: the tasks about a private conversation, and what their history says.
    expect(hidden("tasks").map((row) => row["title"])).toEqual([
      null,
      null,
      "Who runs billing?",
      "Sum up the week",
    ]);
    expect(hidden("task_history").map((row) => row["note"])).toEqual([null, null, null]);

    await database.batch([
      scoped.update(
        resourceScopes,
        { ownerId: as.userId },
        eq(resourceScopes.resourceId, MAILBOX.id),
      ),
    ]);
    const own = await exportOf(workspaceId, as);
    expect(own("threads").map((row) => row["subject"])).toEqual([
      "Invoices at Acme for Dana Okafor",
    ]);
    expect(own("task_history").map((row) => row["note"])).toContain("They asked for a price.");
    expect(own("draft_versions").some((row) => typeof row["body"] === "string")).toBe(true);
  });

  it("CR-139 names only tables the export holds, by their exported columns", () => {
    const names = workspaceTables().map((each) => each.name);
    for (const table of Object.keys(PRIVATE_CONTENT_COLUMNS)) expect(names).toContain(table);
  });

  it("CR-223 every table that names a mailbox says what of it is private", () => {
    const named = workspaceTables()
      .filter(({ table }) => "mailboxId" in table)
      .map(({ name }) => name);
    const said = [...Object.keys(PRIVATE_CONTENT_COLUMNS), ...NO_PRIVATE_CONTENT];
    expect(named.filter((name) => !said.includes(name))).toEqual([]);
  });

  it("CR-223 only who asked for an export downloads it; every other admin sees why not", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const other = { ...as, userId: "usr_another_admin" };
    const { id } = await (await send("POST", "/v1/exports", as)).json<{ id: string }>();
    const [event] = await eventsOf(workspaceId, "export.requested");
    if (event === undefined) throw new Error("no export.requested");
    await exported(event);
    const fileFor = async (who: typeof as) =>
      (await (await send("GET", `/v1/exports/${id}`, who)).json<{ file: string | null }>()).file;
    expect(await fileFor(as)).toBe("ready");
    expect(await fileFor(other)).toBe("not_yours");
    const refused = await send("GET", `/v1/exports/${id}/file`, other);
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({
      error: { code: "data_rights.export_not_yours" },
    });
    expect((await send("GET", `/v1/exports/${id}/file`, as)).status).toBe(200);
  });
});
