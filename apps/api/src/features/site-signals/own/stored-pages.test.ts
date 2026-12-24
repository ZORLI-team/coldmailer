// CR-180: own site signals over the pages research already stored: trying
// one before it is saved, and checking companies researched before it
// existed. Fake values only: the fake web and model server, local D1 and R2.
import { type Id } from "@ce/core/ids";
import { eq, siteSignals } from "@ce/db";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { forgetPages } from "../../../workflows/research/fetch/cache.ts";
import {
  angleSetUp,
  db,
  researched,
  send,
  useContacts,
  useResearch,
  web,
} from "../../angles/fixtures/angles.ts";
import { member } from "../../models/fixtures/models.ts";
import {
  BASE,
  check,
  define,
  DENTISTS,
  DEVELOPERS,
  listedIds,
  modelAnswers,
  seenAt,
  siteWith,
  type Signal,
} from "./fixtures/own-signals.ts";

useResearch();
useContacts();

describe("own site signals over stored pages", () => {
  async function researchedBefore(html: string) {
    const setUp = await angleSetUp();
    siteWith(setUp.domain, html);
    modelAnswers();
    await researched(setUp);
    return { setUp, as: member(setUp.workspaceId) };
  }
  const rowsOf = async (workspaceId: Id<"ws">, code: string) =>
    await db()
      .forWorkspace(workspaceId)
      .select(siteSignals, { where: eq(siteSignals.code, code) });

  it("CR-180 a company researched before the signal is not checked, until its stored pages are; an edit makes it so again and keeps the history", async () => {
    const { setUp, as } = await researchedBefore(DENTISTS.html);
    const signal = await define(as, DENTISTS.signal);
    expect(await seenAt(setUp, signal.id)).toMatchObject({ status: "not_checked" });
    expect(await listedIds(as, `?withoutSignal=${signal.id}`)).toEqual([]);

    const asked = web.pathsAsked(setUp.domain).length;
    expect(await check(as, signal.id)).toEqual({ checked: 1, found: 1, notKept: 0, next: null });
    expect(web.pathsAsked(setUp.domain)).toHaveLength(asked);
    expect(await seenAt(setUp, signal.id)).toMatchObject({
      status: "found",
      quote: DENTISTS.quote,
    });
    expect(await check(as, signal.id)).toEqual({ checked: 0, found: 0, notKept: 0, next: null });

    await send("PATCH", `${BASE}/${signal.id}`, as, { words: ["orthodontics"] });
    expect(await seenAt(setUp, signal.id)).toMatchObject({ status: "not_checked", quote: null });
    expect(await listedIds(as, `?signal=${signal.id}`)).toEqual([]);
    expect(await check(as, signal.id)).toMatchObject({ checked: 1, found: 0 });
    expect(await seenAt(setUp, signal.id)).toMatchObject({ status: "not_found" });
    const versions = (await rowsOf(setUp.workspaceId, signal.id)).map((row) => [
      row.version,
      row.present,
    ]);
    expect(versions.sort()).toEqual([
      [1, true],
      [2, false],
    ]);
  });

  it("CR-180 a company whose copies are gone stays not checked, never not found", async () => {
    const { setUp, as } = await researchedBefore("");
    const signal = await define(as, DENTISTS.signal);
    await forgetPages(env.BLOBS, setUp.domain);
    expect(await check(as, signal.id)).toEqual({ checked: 0, found: 0, notKept: 1, next: null });
    expect(await seenAt(setUp, signal.id)).toMatchObject({ status: "not_checked" });
  });

  it("CR-180 trying a signal shows which companies match and on what, and saves nothing", async () => {
    const { setUp, as } = await researchedBefore(DEVELOPERS.html);
    const tried = async (terms: Record<string, string[]>) =>
      await (await send("POST", `${BASE}/try`, as, terms)).json();
    expect(await tried({ words: ["sdk"] })).toEqual({
      checked: 1,
      matches: [
        {
          companyId: setUp.companyId,
          name: expect.any(String) as string,
          quote: DEVELOPERS.quote,
          sourceUrl: `https://${setUp.domain}/services`,
        },
      ],
    });
    expect(await tried({ words: ["dental implants"] })).toEqual({ checked: 1, matches: [] });
    expect((await (await send("GET", BASE, as)).json<{ items: Signal[] }>()).items).toEqual([]);
  });
});
