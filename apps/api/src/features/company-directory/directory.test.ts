// CR-195: the built-in company list in the Workers pool against local R2 and
// D1: a country's kinds and regions, a search by kind, region, town and name
// with paging, what the workspace has already, and importing what was found
// through the normal import. Nothing outside is called.
import { DIRECTORY_PAGE_SIZE } from "@ce/core/constants";
import { companies } from "@ce/db";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import {
  db,
  imported,
  member,
  provisionedWorkspace,
  send,
  useMailboxesApi,
  type As,
} from "../import/fixtures/imports.ts";
import { loadDirectory, unloadDirectory } from "./fixtures/directory.ts";
import { COMPANY_SIZES, DIRECTORY_FORMAT, MANIFEST_KEY } from "@ce/core/company-directory";
import { kindsFor, labelOf } from "./words.ts";

useMailboxesApi();

const BASE = "/v1/company-directory";
const SEARCH = `${BASE}/US/companies`;

interface Results {
  items: { domain: string; name: string; inWorkspace: boolean }[];
  next: string | null;
}

let as: As;
let workspaceId: Awaited<ReturnType<typeof provisionedWorkspace>>["workspaceId"];

beforeEach(async () => {
  ({ workspaceId } = await provisionedWorkspace());
  as = member(workspaceId);
  await loadDirectory();
});

async function search(query: string): Promise<Results> {
  const response = await send("GET", `${SEARCH}?${query}`, as);
  expect(response.status, await response.clone().text()).toBe(200);
  return await response.json<Results>();
}
const domains = ({ items }: Results) => items.map(({ domain }) => domain);

async function refusal(path: string) {
  const response = await send("GET", path, as);
  const body = await response.json<{ error: { code: string } }>();
  return [response.status, body.error.code];
}

describe("the company list", () => {
  it("CR-195 says there is none until one is loaded, or when its format is another", async () => {
    await unloadDirectory();
    const none = { ready: false, release: null, attribution: null, sizes: [], countries: [] };
    expect(await (await send("GET", BASE, as)).json()).toEqual(none);
    expect(await refusal(`${BASE}/US`)).toEqual([404, "company_directory.not_loaded"]);
    await env.BLOBS.put(MANIFEST_KEY, JSON.stringify({ format: DIRECTORY_FORMAT + 1 }));
    expect(await (await send("GET", BASE, as)).json()).toEqual(none);
  });

  it("CR-195 every route needs resources.read", async () => {
    const outsider = { ...as, deny: "resources.read" as const };
    for (const path of [BASE, `${BASE}/US`, `${SEARCH}?kind=dental_clinic`])
      expect((await send("GET", path, outsider)).status, path).toBe(403);
  });

  it("CR-195 names a country's kinds and regions, and finds a kind by what people call it", async () => {
    expect(await (await send("GET", BASE, as)).json()).toMatchObject({
      ready: true,
      attribution: "Test data",
      sizes: COMPANY_SIZES,
      countries: [{ code: "US", companies: 5 }],
    });
    const all = await (await send("GET", `${BASE}/US`, as)).json<{ kinds: unknown[] }>();
    expect(all.kinds).toHaveLength(2);
    expect(await (await send("GET", `${BASE}/US?q=Dentist`, as)).json()).toMatchObject({
      regions: [
        { code: "CA" },
        { code: "NY", name: "New York", towns: ["Albany", "Buffalo"] },
        { code: "TX" },
      ],
      kinds: [{ key: "dental_clinic", label: "Dental clinic", companies: 4 }],
    });
    expect(await refusal(`${BASE}/FR`)).toEqual([404, "company_directory.unknown_country"]);
  });

  it("CR-195 a kind named so comes before one the words only relate to", () => {
    const kind = (path: string, rows: number) => ({ path, rows, blocks: [] });
    const kinds = {
      health_care: kind("health_care", 1),
      dental_clinic: kind("health_care/dental_clinic", 9),
    };
    expect(kindsFor(kinds, "health").map(([key]) => key)).toEqual(["health_care", "dental_clinic"]);
    expect(kindsFor(kinds, "roofer")).toEqual([]);
    expect(labelOf("b2b_dental_lab")).toBe("B2B dental lab");
  });

  it("CR-195 searches by kind, region, town and name", async () => {
    const first = await search("kind=dental_clinic");
    expect(first).toMatchObject({ next: null });
    expect(first.items[1]).toEqual({
      domain: "kilndental.example",
      name: "Kiln Dental",
      industry: "Dental clinic",
      location: "Albany, NY, United States",
      places: 2,
      size: null,
      inWorkspace: false,
    });
    expect(domains(await search("kind=dental_clinic&region=CA"))).toEqual(["pinedental.example"]);
    expect(domains(await search("kind=dental_clinic&region=NY"))).toHaveLength(3);
    expect(domains(await search("kind=dental_clinic&town=montreal"))).toEqual([
      "cretedental.example",
    ]);
    expect(domains(await search("kind=dental_clinic&name=lumen"))).toEqual(["lumendental.example"]);
    expect(domains(await search("kind=software_development&kind=dental_clinic&region=TX"))).toEqual(
      ["northwind.example"],
    );
  });

  it("CR-198 finds companies of the sizes asked for, and says each one's size", async () => {
    const kinds = "kind=software_development&kind=dental_clinic";
    const one = await search(`${kinds}&size=11-50`);
    expect(one.items).toMatchObject([{ domain: "lumendental.example", size: "11-50" }]);
    expect(domains(await search(`${kinds}&size=11-50&size=51-200`))).toEqual([
      "northwind.example",
      "lumendental.example",
    ]);
    expect(domains(await search(`${kinds}&size=1-10`))).toEqual([]);
    expect((await send("GET", `${SEARCH}?${kinds}&size=12`, as)).status).toBe(400);
  });

  it("CR-195 refuses an unknown kind and a cursor no search answered", async () => {
    expect(await refusal(`${SEARCH}?kind=wizard`)).toEqual([422, "company_directory.unknown_kind"]);
    expect(await refusal(`${SEARCH}?kind=constructor`)).toEqual([
      422,
      "company_directory.unknown_kind",
    ]);
    expect(await refusal(`${SEARCH}?kind=dental_clinic&cursor=x`)).toEqual([
      422,
      "company_directory.bad_cursor",
    ]);
  });

  it("CR-195 pages through every company once, across blocks", async () => {
    const block = (from: number, count: number) =>
      Array.from(
        { length: count },
        (_, at) =>
          [`Studio ${String(from + at)}`, `s${String(from + at)}.example`, "NY", "", 1] as const,
      );
    const half = DIRECTORY_PAGE_SIZE / 2;
    // A page ends inside the second block, and the second page fills exactly.
    await loadDirectory([block(0, half + 1), block(half + 1, DIRECTORY_PAGE_SIZE + half - 1)]);
    const one = await search("kind=dental_clinic");
    expect(one.items).toHaveLength(DIRECTORY_PAGE_SIZE);
    const two = await search(`kind=dental_clinic&cursor=${String(one.next)}`);
    expect(two.items).toHaveLength(DIRECTORY_PAGE_SIZE);
    expect(two.next).toBeNull();
    expect(new Set([...domains(one), ...domains(two)]).size).toBe(DIRECTORY_PAGE_SIZE * 2);
  });

  it("CR-222 names a company of two of the kinds once", async () => {
    const kinds = "kind=dental_clinic&kind=software_development";
    await loadDirectory([
      [["Two Trades", "two.example", "NY", "", 1]],
      [["Two Trades", "two.example", "NY", "", 1]],
    ]);
    const { items } = await search("kind=dental_clinic");
    expect(items).toHaveLength(1);
    expect(new Set(domains(await search(kinds))).size).toBe(domains(await search(kinds)).length);
  });

  it("CR-195 found companies are imported with what is known, and then marked as here already", async () => {
    const { items } = await search("kind=dental_clinic&region=NY");
    const picked = items.slice(0, 2);
    const body = { source: "discovery", companies: picked };
    expect(await imported(as, body)).toMatchObject({
      rows: 2,
      companiesAdded: 2,
      contactsAdded: 0,
    });
    const rows = await db().forWorkspace(workspaceId).select(companies);
    expect(rows.find(({ domain }) => domain === "kilndental.example")).toMatchObject({
      name: "Kiln Dental",
      industry: "Dental clinic",
      location: "Albany, NY, United States",
      employees: null,
      source: "discovery",
    });
    const again = await search("kind=dental_clinic&region=NY");
    expect(again.items.map(({ inWorkspace }) => inWorkspace)).toEqual([true, true, false]);
    expect((await imported(as, body)).skipped.map(({ reason }) => reason)).toEqual([
      "already_in_workspace",
      "already_in_workspace",
    ]);
  });
});
