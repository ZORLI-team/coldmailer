import { D1_BOUND_PARAMETERS_MAX } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { newId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import * as db from "../src/index.ts";
import {
  createDatabase,
  eq,
  inArray,
  inJsonList,
  outboxEvents,
  settings,
  type ScopedQuery,
} from "../src/index.ts";
import * as schema from "../src/schema/index.ts";
import { stubD1 } from "./stub-d1.ts";

const NOW = Date.UTC(2026, 10, 15);
const WS_A = newId("ws");
const WS_B = newId("ws");

function database(failWith?: Error) {
  const stub = stubD1(failWith);
  return { ...stub, database: createDatabase(stub.d1, { now: () => NOW }) };
}

describe("db.forWorkspace(id)", () => {
  const { database: data } = database();
  const scoped = data.forWorkspace(WS_A);

  it("AC-F004-1 adds the workspace filter to every read it builds", () => {
    const all = scoped.select(settings).toSQL();
    expect(all.sql).toMatch(/where "settings"\."workspace_id" = \?$/);
    expect(all.params).toEqual([WS_A]);

    const filtered = scoped
      .select(settings, {
        where: eq(settings.section, "mail"),
        orderBy: [settings.createdAt],
        limit: 5,
        offset: 10,
      })
      .toSQL();
    expect(filtered.sql).toMatch(
      /where \("settings"\."workspace_id" = \? and "settings"\."section" = \?\) order by "settings"\."created_at" limit \? offset \?$/,
    );
    expect(filtered.params).toEqual([WS_A, "mail", 5, 10]);
  });

  it("AC-F004-1 CR-123 adds the workspace filter to every grouped read it builds", () => {
    const grouped = scoped
      .aggregate(
        db.resultCounts,
        { key: db.resultCounts.key, sent: db.sumOf(db.resultCounts.sent) },
        {
          where: eq(db.resultCounts.dimension, "persona"),
          groupBy: [db.resultCounts.key],
          limit: 3,
        },
      )
      .toSQL();
    expect(grouped.sql).toMatch(
      /select "key", coalesce\(sum\("sent"\), 0\) from "result_counts" where \("result_counts"\."workspace_id" = \? and "result_counts"\."dimension" = \?\) group by "result_counts"\."key" limit \?$/,
    );
    expect(grouped.params).toEqual([WS_A, "persona", 3]);
  });

  it("AC-F004-1 adds the workspace filter to every update it builds, and never moves a row", () => {
    const changes = { section: "mail", workspaceId: WS_B, createdAt: 1 } as { section: string };
    const update = scoped.update(settings, changes, eq(settings.section, "old")).toSQL();
    expect(update.sql).toMatch(
      /^update "settings" set "updated_at" = \?, "section" = \? where \("settings"\."workspace_id" = \? and "settings"\."section" = \?\) returning/,
    );
    expect(update.params).toEqual([NOW, "mail", WS_A, "old"]);

    const everything = scoped.update(settings, { version: 2 }).toSQL();
    expect(everything.sql).toMatch(/where "settings"\."workspace_id" = \? returning/);
  });

  it("AC-F004-1 adds the workspace filter to every delete it builds", () => {
    const one = scoped.delete(settings, eq(settings.section, "mail")).toSQL();
    expect(one.sql).toMatch(
      /^delete from "settings" where \("settings"\."workspace_id" = \? and "settings"\."section" = \?\)/,
    );
    expect(one.params).toEqual([WS_A, "mail"]);
    expect(scoped.delete(settings).toSQL().params).toEqual([WS_A]);
  });

  it("AC-F004-1 sets the workspace and timestamps on every insert, whatever the row says", () => {
    const row = { section: "mail", value: { on: true }, workspaceId: WS_B, createdAt: 12345 };
    const insert = scoped.insert(settings, [row, { section: "inbox", value: {} }]).toSQL();
    expect(insert.params.filter((param) => param === WS_A)).toHaveLength(2);
    expect(insert.params).not.toContain(WS_B);
    expect(insert.params).not.toContain(12345);
    expect(insert.params.filter((param) => param === NOW)).toHaveLength(4);
    expect(() => scoped.insert(settings, [])).toThrow(
      expect.objectContaining({ code: "validation.invalid_input" }),
    );
  });

  it("CR-139 refuses a query over D1's bound values, and splits many rows into inserts within it", () => {
    const many = Array.from({ length: D1_BOUND_PARAMETERS_MAX + 1 }, (_, at) => `s${String(at)}`);
    expect(() => scoped.select(settings, { where: inArray(settings.section, many) })).toThrow(
      expect.objectContaining({ code: "db.too_many_parameters" }),
    );
    expect(
      scoped.select(settings, { where: inJsonList(settings.section, many) }).toSQL().params,
    ).toHaveLength(2);
    const rows = many.map((section) => ({ section, value: {} }));
    const inserts = scoped.insertMany(settings, rows);
    expect(inserts.length).toBeGreaterThan(1);
    for (const insert of inserts)
      expect(insert.toSQL().params.length).toBeLessThanOrEqual(D1_BOUND_PARAMETERS_MAX);
    const inserted = inserts.flatMap((insert) => insert.toSQL().params);
    expect(inserted.filter((param) => typeof param === "string" && param.startsWith("s"))).toEqual(
      many,
    );
  });

  it("AC-F004-1 limits instance helpers to rows without a workspace", () => {
    const instance = data.forInstance();
    expect(instance.workspaceId).toBeNull();
    expect(instance.select(settings).toSQL().sql).toMatch(
      /where "settings"\."workspace_id" is null$/,
    );
    expect(instance.delete(settings).toSQL().sql).toMatch(
      /where "settings"\."workspace_id" is null/,
    );
    // A row from untyped input that names a workspace: the scope still wins.
    const untrusted = { section: "mail", value: {}, workspaceId: WS_A };
    const insert = instance.insert(settings, untrusted);
    expect(insert.toSQL().params).not.toContain(WS_A);
  });

  it("AC-F004-1 refuses anything but a workspace id", () => {
    expect(() => data.forWorkspace("usr_01JC0000000000000000000000")).toThrow(AppError);
    expect(() => data.forWorkspace("")).toThrow(expect.objectContaining({ code: "id.invalid" }));
    expect(data.forWorkspace(WS_B).workspaceId).toBe(WS_B);
  });

  it("every table has workspace_id, created_at and updated_at (CL-DATA-02)", () => {
    const tables = Object.values(schema);
    expect(tables).toHaveLength(108);
    for (const table of tables) {
      expect(table.workspaceId.name).toBe("workspace_id");
      expect(table.createdAt.name).toBe("created_at");
      expect(table.updatedAt.name).toBe("updated_at");
    }
  });
});

describe("db.batch()", () => {
  it("AC-F004-2 hands out scoped helpers only, never the raw Drizzle client", () => {
    const { database: data } = database();
    expect(Object.keys(data).sort()).toEqual([
      "batch",
      "forInstance",
      "forWorkspace",
      "refreshPlaces",
      "refreshStatistics",
      "staleWorkspaces",
    ]);
    expect(Object.isFrozen(data)).toBe(true);
    for (const name of ["drizzle", "db", "client", "raw"]) expect(db).not.toHaveProperty(name);
  });

  it("AC-F004-3 runs every query in one D1 batch", async () => {
    const { database: data, batches } = database();
    const scoped = data.forWorkspace(WS_A);
    const results = await data.batch([
      scoped.insert(settings, { section: "mail", value: {} }),
      scoped.select(outboxEvents),
    ]);
    expect(results).toHaveLength(2);
    expect(batches).toHaveLength(1);
    expect(batches[0]?.map((statement) => statement.sql.split(" ")[0])).toEqual([
      "insert",
      "select",
    ]);
    expect(await data.batch([])).toEqual([]);
  });

  it("AC-F004-3 refuses queries that a scoped repository did not build", async () => {
    const { database: data, batches } = database();
    const other = createDatabase(stubD1().d1).forWorkspace(WS_A).select(settings);
    const forged = {
      toSQL: () => ({ sql: "delete from settings", params: [] }),
    } as unknown as ScopedQuery<unknown>;
    await expect(data.batch([forged])).rejects.toMatchObject({ code: "db.unscoped_query" });
    await expect(data.batch([other])).rejects.toMatchObject({ code: "db.unscoped_query" });
    expect(batches).toHaveLength(0);
  });

  it("AC-F004-3 reports a failed batch as a conflict or a retryable write failure", async () => {
    const conflict = database(new Error("D1_ERROR: UNIQUE constraint failed: outbox_events.id"));
    const query = conflict.database.forWorkspace(WS_A).select(settings);
    await expect(conflict.database.batch([query])).rejects.toMatchObject({
      code: "resource.conflict",
      kind: "permanent",
    });

    const down = database(new Error("D1_ERROR: network connection lost"));
    const other = down.database.forWorkspace(WS_A).select(settings);
    await expect(down.database.batch([other])).rejects.toMatchObject({
      code: "db.write_failed",
      kind: "retryable",
    });
  });
});
