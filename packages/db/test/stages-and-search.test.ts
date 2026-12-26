// CR-230: the statements that work stored stages out again, and which way a
// text is looked for. What they answer is tested against D1 in @ce/api.
import { SEARCH_INDEX_MATCHES_MAX } from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import { companySearch, contacts, createDatabase, personSearch, type SQL } from "../src/index.ts";
import { trigramQuery } from "../src/repository/expressions.ts";

/** A D1 stand-in whose reads answer `answers`, one after the other, then nothing. */
function database(...answers: Record<string, unknown>[][]) {
  const ran: string[] = [];
  const batches: string[][] = [];
  const next = (sql: string) => {
    ran.push(sql);
    return answers.shift() ?? [];
  };
  const prepare = (sql: string): object => ({
    sql,
    bind: () => prepare(sql),
    all: () => Promise.resolve({ results: next(sql) }),
    raw: () => Promise.resolve(next(sql).map((row) => Object.values(row))),
    run: () => Promise.resolve(next(sql)),
  });
  const batch = (statements: { sql: string }[]) => {
    batches.push(statements.map(({ sql }) => sql));
    return Promise.resolve([]);
  };
  const db = createDatabase({ prepare, batch } as unknown as D1Database);
  return { db, workspace: db.forWorkspace(newId("ws")), ran, batches };
}

const LIMITS = { marks: 2, parts: 3 };
const marks = (kind: string, count = 1) =>
  Array.from({ length: count }, (_, at) => ({ kind, id: `${kind}_${String(at)}` }));

describe("working stored stages out again (CR-230)", () => {
  it("is done at once without marks", async () => {
    const { db, batches } = database([]);
    expect(await db.refreshPlaces(newId("ws"), LIMITS)).toBe(true);
    expect(batches).toEqual([]);
  });

  it("removes the marks before it writes, all in one batch", async () => {
    const { db, batches } = database([...marks("company"), ...marks("enrollment")]);
    await db.refreshPlaces(newId("ws"), LIMITS);
    const [[first = "", second = "", ...writes] = []] = batches;
    expect([first, second].every((sql) => sql.startsWith("delete from place_marks"))).toBe(true);
    expect(writes.map((sql) => /^update (\w+) set stage/.exec(sql)?.[1])).toEqual([
      "companies",
      "contacts",
      "enrollments",
    ]);
  });

  it("marks who a sequence or a domain stands for, and goes on with them", async () => {
    const { db, batches } = database(marks("sequence"), marks("domain"), []);
    expect(await db.refreshPlaces(newId("ws"), LIMITS)).toBe(true);
    const marked = batches.map((batch) => batch.filter((sql) => sql.startsWith("insert into")));
    expect(marked.map(({ length }) => length)).toEqual([1, 2]);
  });

  it("stops after its parts and says that more is left", async () => {
    const full = marks("company", LIMITS.marks);
    const { db, batches } = database(full, full, full, full);
    expect(await db.refreshPlaces(newId("ws"), LIMITS)).toBe(false);
    expect(batches).toHaveLength(LIMITS.parts);
  });

  it("names the workspaces that have marks, and refreshes the statistics", async () => {
    const { db, ran } = database([{ id: "ws_1" }]);
    expect(await db.staleWorkspaces(1)).toEqual(["ws_1"]);
    await db.refreshStatistics();
    expect(ran.at(-1)).toBe("PRAGMA optimize");
  });
});

describe("searching by a part of a text (CR-230)", () => {
  it("asks for parts spread over the text, quoted, and none for a short one", () => {
    expect(trigramQuery("ab")).toBeNull();
    expect(trigramQuery("abc")).toBe('"abc"');
    expect(trigramQuery('a"bc')).toBe('"a""b" AND """bc"');
    expect(trigramQuery("x".repeat(100))).toBe('"xxx"');
    expect(trigramQuery("abcdefghijklmnopqrstuvwxyz0123456789")?.split(" AND ")).toHaveLength(6);
  });

  const few = SEARCH_INDEX_MATCHES_MAX;
  const many = SEARCH_INDEX_MATCHES_MAX + 1;
  const uses = (
    { workspace }: ReturnType<typeof database>,
    where: SQL,
    index: "companies_search" | "contacts_search",
  ) => workspace.select(contacts, { where }).toSQL().sql.includes(`"${index}" match`);

  it("reads companies through the index only when few have the text", async () => {
    for (const [counted, indexed] of [
      [few, true],
      [many, false],
    ] as const) {
      const given = database([{ companies: counted }]);
      const where = await companySearch(given.workspace, "copperleaf");
      expect(uses(given, where, "companies_search")).toBe(indexed);
    }
    const short = database();
    expect(uses(short, await companySearch(short.workspace, "co"), "companies_search")).toBe(false);
    expect(short.ran).toEqual([]);
  });

  it("reads people through each index only when few have the text", async () => {
    for (const [firms, people, byCompany, byPerson] of [
      [few, few, true, true],
      [few, many, true, false],
      [many, few, false, false],
    ] as const) {
      const given = database([{ firms, people }]);
      const where = await personSearch(given.workspace, "copperleaf");
      expect(uses(given, where, "companies_search")).toBe(byCompany);
      expect(uses(given, where, "contacts_search")).toBe(byPerson);
    }
  });
});
