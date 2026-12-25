// CR-208: the one structure of the API's lists, on local D1 with rows that
// share times and scores, and rows without a score.
import { OpenAPIHono } from "@hono/zod-openapi";
import { newId } from "@ce/core/ids";
import { createDatabase, fitScores, type NewRow, type Row } from "@ce/db";
import { migrate } from "../../events/fixtures/database.ts";
import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { decodeCursor, encodeCursor } from "./cursor.ts";
import {
  anyOf,
  defineList,
  itemFields,
  listQuery,
  listRead,
  pageQuery,
  readPage,
  since,
  until,
  type ListRead,
  type Page,
} from "./index.ts";

const WS = newId("ws");
const database = createDatabase(env.DB);
const workspace = database.forWorkspace(WS);
const other = database.forWorkspace(newId("ws"));

/** Best score first; companies with the same score by id. */
const SCORES = defineList({
  sorts: {
    score: [
      { field: "score", column: fitScores.score, emptyAs: -1 },
      { field: "companyId", column: fitScores.companyId, descending: true },
      { field: "personaId", column: fitScores.personaId, descending: true },
    ],
    scoredAt: [
      { field: "scoredAt", column: fitScores.scoredAt },
      { field: "companyId", column: fitScores.companyId },
      { field: "personaId", column: fitScores.personaId },
    ],
    company: [
      { field: "companyId", column: fitScores.companyId },
      { field: "personaId", column: fitScores.personaId },
    ],
  },
  defaultSort: "-score",
  filters: {
    status: anyOf(fitScores.status, z.enum(["accepted", "rejected"]), "Where the company stands."),
    scoredSince: since(fitScores.scoredAt, "Scored at this time or later."),
    scoredUntil: until(fitScores.scoredAt, "Scored before this time."),
  },
});
type ScoreRow = Row<typeof fitScores>;
const ITEM = itemFields(
  z.object({ companyId: z.string(), score: z.number(), why: z.string(), at: z.number() }),
  {
    always: ["companyId"],
    table: fitScores,
    columns: { why: ["reason"], at: ["scoredAt"] },
  },
);
const query = z.object(listQuery(SCORES, ITEM));

const score = (
  companyId: string,
  value: number | null,
  scoredAt: number,
  status: "accepted" | "rejected" = "accepted",
): NewRow<typeof fitScores> => ({
  companyId,
  personaId: "per_1",
  personaVersion: 1,
  runId: "cor_1",
  status,
  source: "answers",
  score: value,
  threshold: 50,
  reason: "Fits.",
  scoredAt,
});

beforeAll(async () => {
  await migrate(env.DB);
  await database.batch([
    ...workspace.insertMany(fitScores, [
      score("co_a", 80, 1),
      score("co_b", 80, 1),
      score("co_c", null, 2),
      score("co_d", 90, 2),
      score("co_e", null, 2, "rejected"),
      score("co_f", 0, 3, "rejected"),
    ]),
    other.insert(fitScores, score("co_z", 85, 2)),
  ]);
});

/** Every page, following `nextCursor`. */
async function pages(input: Record<string, unknown>): Promise<string[][]> {
  const read: string[][] = [];
  let cursor: string | null = null;
  do {
    const list: ListRead = listRead(
      SCORES,
      query.parse({ ...input, ...(cursor !== null && { cursor }) }),
    );
    const page: Page<ScoreRow> = list.pageOf(await workspace.select(fitScores, list));
    read.push(page.rows.map(({ companyId }) => companyId));
    cursor = page.nextCursor;
  } while (cursor !== null && read.length < 10);
  return read;
}

describe("lists (CR-208)", () => {
  it("gives every row once, though rows share a score or have none, and no empty last page", async () => {
    expect(await pages({ limit: "2" })).toEqual([
      ["co_d", "co_a"],
      ["co_b", "co_f"],
      ["co_c", "co_e"],
    ]);
    expect(await pages({ limit: "1", sort: "score" })).toEqual(
      ["co_e", "co_c", "co_f", "co_b", "co_a", "co_d"].map((id) => [id]),
    );
    expect(await pages({ limit: "4", sort: "-scoredAt" })).toEqual([
      ["co_f", "co_e", "co_d", "co_c"],
      ["co_b", "co_a"],
    ]);
  });

  it("goes on from the last row when rows before it are gone or new", async () => {
    const first = listRead(SCORES, query.parse({ limit: 2, sort: "scoredAt" }));
    const { nextCursor } = first.pageOf(await workspace.select(fitScores, first));
    const added = score("co_0", 10, 0);
    await database.batch([workspace.insert(fitScores, added)]);
    const second = listRead(
      SCORES,
      query.parse({ limit: 2, sort: "scoredAt", cursor: nextCursor }),
    );
    const { rows } = second.pageOf(await workspace.select(fitScores, second));
    await database.batch([
      workspace.delete(fitScores, listRead(SCORES, query.parse({ scoredUntil: 1 })).where),
    ]);
    expect(rows.map(({ companyId }) => companyId)).toEqual(["co_c", "co_d"]);
  });

  it("keeps rows with any value of a repeated filter, and all the different filters", async () => {
    expect(await pages({ status: "rejected" })).toEqual([["co_f", "co_e"]]);
    expect((await pages({ status: ["rejected", "accepted"] })).flat()).toHaveLength(6);
    expect(await pages({ status: "accepted", scoredSince: "2", scoredUntil: "3" })).toEqual([
      ["co_d", "co_c"],
    ]);
  });

  it("refuses an order it does not offer, a page too large and a cursor of another order", () => {
    expect(query.safeParse({ sort: "reason" }).success).toBe(false);
    expect(query.safeParse({ limit: "101" }).success).toBe(false);
    expect(query.safeParse({ status: "unknown" }).success).toBe(false);
    const cursor = encodeCursor("-score", [80, "co_a", "per_1"]);
    expect(decodeCursor(cursor, "-score", 3)).toEqual([80, "co_a", "per_1"]);
    const invalid = expect.objectContaining({ code: "list.cursor_invalid", status: 400 }) as Error;
    for (const wrong of [
      "%%%",
      "",
      encodeCursor("-score", [80]),
      encodeCursor("score", [1, "a", "b"]),
    ])
      expect(() => decodeCursor(wrong, "-score", 3)).toThrow(invalid);
    expect(() => listRead(SCORES, query.parse({ sort: "score", cursor }))).toThrow(invalid);
  });

  it("keeps a cursor whole whatever letters its values hold", () => {
    const position = ["Zoë & Søn 株式会社", 0];
    expect(decodeCursor(encodeCursor("name", position), "name", 2)).toEqual(position);
  });

  it("goes straight to the cursor's place in an index that has the order", async () => {
    const cursor = encodeCursor("-company", ["co_c", "per_1"]);
    const list = listRead(SCORES, query.parse({ sort: "-company", cursor }));
    expect((await workspace.select(fitScores, list)).map(({ companyId }) => companyId)).toEqual([
      "co_b",
      "co_a",
    ]);
    const { sql, params } = workspace.select(fitScores, list).toSQL();
    const plan = await env.DB.prepare(`explain query plan ${sql}`)
      .bind(...params)
      .all<{ detail: string }>();
    expect(plan.results.map(({ detail }) => detail)).toEqual([
      "SEARCH fit_scores USING INDEX fit_scores_workspace_company_persona (workspace_id=? AND (company_id,persona_id)<(?,?))",
    ]);
  });

  it("CR-211 reads and answers only the fields chosen, and what names the item", async () => {
    for (const fields of ["why", ["why"], " why ,companyId"]) {
      const read = listRead(SCORES, query.parse({ limit: 1, fields }), ITEM);
      expect(read.wants("why")).toBe(true);
      expect(read.wants("score", "at")).toBe(false);
      const { sql } = pageQuery(workspace, fitScores, read).toSQL();
      expect(sql).toMatch(/^select "company_id", "reason", "score", "persona_id" from /);
      const { rows, nextCursor } = await readPage(workspace, fitScores, read);
      expect(nextCursor).not.toBeNull();
      const items = rows.map((row) => ({ companyId: row.companyId, score: 1, why: row.reason }));
      expect(read.trim(items)).toEqual([
        { companyId: rows[0]?.companyId, why: expect.any(String) as string },
      ]);
    }
    const all = listRead(SCORES, query.parse({}), ITEM);
    expect(all.columns).toBeNull();
    expect(all.trim([{ companyId: "co_1", score: 1 }])).toEqual([{ companyId: "co_1", score: 1 }]);
    for (const fields of ["", "nothing", "why,secret"])
      expect(query.safeParse({ fields }).success, fields).toBe(false);
  });

  it("CR-211 a field that no column makes has to say where it is from", () => {
    const item = z.object({ id: z.string(), companyName: z.string() });
    expect(() => itemFields(item, { table: fitScores, always: ["id"] })).toThrow(/field id/);
  });

  it("describes the same fields in the API's document", () => {
    const app = new OpenAPIHono();
    app.openAPIRegistry.registerPath({
      method: "get",
      path: "/scores",
      request: { query },
      responses: { 200: { description: "Scores." } },
    });
    const document = app.getOpenAPI31Document({
      openapi: "3.1.0",
      info: { title: "", version: "1" },
    });
    const parameters = document.paths?.["/scores"]?.get?.parameters ?? [];
    expect(parameters).toEqual([
      expect.objectContaining({ name: "cursor", required: false }),
      expect.objectContaining({
        name: "limit",
        required: false,
        schema: expect.objectContaining({ default: 50, maximum: 100 }) as unknown,
      }),
      expect.objectContaining({
        name: "sort",
        required: false,
        schema: expect.objectContaining({
          enum: ["score", "-score", "scoredAt", "-scoredAt", "company", "-company"],
          default: "-score",
        }) as unknown,
      }),
      expect.objectContaining({
        name: "status",
        required: false,
        schema: expect.objectContaining({
          anyOf: [
            expect.objectContaining({ type: "string" }),
            expect.objectContaining({ type: "array" }),
          ],
        }) as unknown,
      }),
      expect.objectContaining({ name: "scoredSince", required: false }),
      expect.objectContaining({ name: "scoredUntil", required: false }),
      expect.objectContaining({
        name: "fields",
        required: false,
        schema: expect.objectContaining({
          type: "array",
          items: { type: "string", enum: ["companyId", "score", "why", "at"] },
        }) as unknown,
      }),
    ]);
  });
});
