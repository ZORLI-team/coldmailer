// CR-210: the companies list by name, by its filters and with a total, all in
// one query of the caller's workspace.
import { companies } from "@ce/db";
import { newId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import { db, member, provisionedWorkspace, send, useMailboxesApi } from "./fixtures/imports.ts";

useMailboxesApi();

interface Page {
  items: { domain: string }[];
  nextCursor: string | null;
  total?: number;
}

const COMPANIES: readonly (readonly [string, string | null, string | null, "csv" | "discovery"])[] =
  [
    ["zulu.example", "birch Studio", "Design", "csv"],
    ["acorn.example", null, "Logistics", "discovery"],
    ["yak.example", "Birch Partners", "Logistics", "csv"],
    ["xylo.example", "Cedar", null, "csv"],
  ];

async function listed() {
  const { workspaceId } = await provisionedWorkspace();
  for (const [domain, name, industry, source] of COMPANIES)
    await db()
      .forWorkspace(workspaceId)
      .insert(companies, {
        id: newId("co"),
        domain,
        name,
        employees: null,
        industry,
        location: null,
        status: "new",
        source,
        importId: null,
        addedBy: "usr_owner",
      });
  const as = member(workspaceId);
  return async (query: string): Promise<Page> => {
    const response = await send("GET", `/v1/companies?${query}`, as);
    expect(response.status, query).toBe(200);
    return await response.json<Page>();
  };
}
const domains = (page: Page) => page.items.map(({ domain }) => domain);

describe("filters and order of the companies list (CR-210)", () => {
  it("CR-210 orders by name in any case, by domain without one, across pages both ways", async () => {
    const read = await listed();
    const byName = ["acorn.example", "yak.example", "zulu.example", "xylo.example"];
    for (const [sort, expected] of [
      ["name", byName],
      ["-name", byName.toReversed()],
    ] as const) {
      const seen: string[] = [];
      let cursor = "";
      for (let pages = 0; pages < COMPANIES.length; pages += 1) {
        const page = await read(`sort=${sort}&limit=1${cursor}`);
        seen.push(...domains(page));
        cursor = `&cursor=${page.nextCursor ?? ""}`;
        expect(page.nextCursor === null).toBe(pages === COMPANIES.length - 1);
      }
      expect(seen).toEqual(expected);
    }
  });

  it("CR-210 a repeated field means any of its values, different fields must all match", async () => {
    const read = await listed();
    expect(domains(await read("industry=Logistics"))).toEqual(["yak.example", "acorn.example"]);
    expect(domains(await read("industry=Logistics&industry=Design&source=csv"))).toEqual([
      "yak.example",
      "zulu.example",
    ]);
    expect(domains(await read("stage=not_started&stage=researching&q=cedar"))).toEqual([
      "xylo.example",
    ]);
    expect(domains(await read("addedUntil=1"))).toEqual([]);
  });

  it("CR-210 counts every matching row when asked, whatever the page", async () => {
    const read = await listed();
    const first = await read("source=csv&limit=2&include=total");
    expect(first).toMatchObject({ total: 3 });
    expect(first.items).toHaveLength(2);
    const second = await read(`source=csv&limit=2&include=total&cursor=${first.nextCursor ?? ""}`);
    expect(second).toMatchObject({ total: 3, nextCursor: null });
    expect(await read("source=mail&include=total")).toMatchObject({ items: [], total: 0 });
    expect(await read("source=csv")).not.toHaveProperty("total");
  });
});
