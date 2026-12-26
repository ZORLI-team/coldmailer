// CR-209: callers that page the older ways (`before`, `offset`, `page`) get
// the pages they always got, next to callers that page with `cursor`.
import { newId } from "@ce/core/ids";
import { createDatabase, fitScores } from "@ce/db";
import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { migrate } from "../../events/fixtures/database.ts";
import type { ListDefinition } from "./define.ts";
import {
  afterText,
  afterValue,
  BY_OFFSET,
  BY_PAGE,
  defineList,
  itemFields,
  listQuery,
  listRead,
  type Page,
} from "./index.ts";

const database = createDatabase(env.DB);
const workspace = database.forWorkspace(newId("ws"));
const ITEM = itemFields(z.object({ id: z.string() }));
const LIST = {
  sorts: {
    scoredAt: [
      { field: "scoredAt", column: fitScores.scoredAt },
      { field: "companyId", column: fitScores.companyId },
    ],
  },
  defaultSort: "-scoredAt",
  filters: {},
  pageSize: 2,
} as const;

type AnyList = ListDefinition<"scoredAt", typeof LIST.filters, string | number>;
type Read = Page<{ companyId: string }>;

async function page(list: AnyList, input: Record<string, unknown> = {}): Promise<Read> {
  const query = z.object(listQuery(list, ITEM)).parse(input);
  const read = listRead(list, query);
  return read.pageOf(await workspace.select(fitScores, read));
}

/** Every page, sending `next` back as `field`. */
async function pages(list: AnyList, field: string): Promise<string[][]> {
  const read: string[][] = [];
  let input: Record<string, unknown> = {};
  while (read.length < 10) {
    const { rows, next } = await page(list, input);
    read.push(rows.map(({ companyId }) => companyId));
    if (next === null) break;
    input = { [field]: String(next) };
  }
  return read;
}

beforeAll(async () => {
  await migrate(env.DB);
  const row = (companyId: string, scoredAt: number) => ({
    companyId,
    personaId: "prs_1",
    personaVersion: 1,
    runId: "cor_1",
    status: "accepted" as const,
    source: "answers" as const,
    threshold: 50,
    reason: "Fits.",
    scoredAt,
  });
  await database.batch(
    workspace.insertMany(fitScores, [row("a", 1), row("b", 1), row("c", 1), row("d", 2)]),
  );
});

describe("the older ways to page (CR-209)", () => {
  it("goes on by offset, page and the last row's values", async () => {
    const whole = [
      ["d", "c"],
      ["b", "a"],
    ];
    expect(await pages(defineList({ ...LIST, legacy: BY_OFFSET }), "offset")).toEqual(whole);
    expect(await pages(defineList({ ...LIST, legacy: BY_PAGE }), "page")).toEqual(whole);
    const byText = afterText(
      "before",
      z.string(),
      (value) => {
        const [at, id = ""] = value.split(":");
        return [Number(at), id];
      },
      (last) => last.join(":"),
    );
    expect(await pages(defineList({ ...LIST, legacy: byText }), "before")).toEqual(whole);
  });

  it("skips rows with the same time only for a `before` that names the time alone, not for `cursor`", async () => {
    const list = defineList({ ...LIST, legacy: afterValue("before", z.coerce.number().int()) });
    expect(await pages(list, "before")).toEqual([["d", "c"], []]);
    const { nextCursor } = await page(list);
    const second = await page(list, { cursor: nextCursor });
    expect(second.rows.map(({ companyId }) => companyId)).toEqual(["b", "a"]);
    expect(second).toMatchObject({ next: null, nextCursor: null });
  });

  it("has no number for a page read with `cursor` or in another order, and takes none in another order", async () => {
    const list = defineList({ ...LIST, legacy: BY_OFFSET });
    const { nextCursor } = await page(list, { limit: "1" });
    expect(await page(list, { limit: "1", cursor: nextCursor })).toMatchObject({
      next: null,
      nextCursor: expect.any(String) as string,
    });
    expect((await page(list, { sort: "scoredAt" })).next).toBeNull();
    await expect(page(list, { sort: "scoredAt", offset: "2" })).rejects.toMatchObject({
      code: "list.cursor_invalid",
    });
  });
});
