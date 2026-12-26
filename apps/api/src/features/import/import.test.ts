// T-047: CSV and domain-list imports (F-036) in the Workers pool against
// local D1: columns are mapped (guessed or chosen), domains normalised, the
// workspace's companies and people deduped, skipped rows reported with
// reasons (AC-F036-1), and each route behind its key (docs/permissions.md).
// Suppressed addresses and do-not-contact domains: filters.test.ts.
import { IMPORT_FILE_ROWS_MAX, IMPORT_ROWS_MAX } from "@ce/core/constants";
import { companies, contacts, imports } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  db,
  imported,
  member,
  MESSY_CSV,
  provisionedWorkspace,
  send,
  useMailboxesApi,
} from "./fixtures/imports.ts";

useMailboxesApi();

const csv = (text: string, extra: Record<string, unknown> = {}) => ({
  source: "csv",
  csv: text,
  fileName: "agencies.csv",
  ...extra,
});

async function rowsOf(workspaceId: string) {
  const workspace = db().forWorkspace(workspaceId);
  return {
    companies: await workspace.select(companies),
    contacts: await workspace.select(contacts),
  };
}

describe("imports", () => {
  it("CL-SEC-01 previewing and importing need campaigns.launch; reading companies and imports resources.read", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const owner = member(workspaceId);
    const body = { source: "domains", domains: "kilnandco.example" };
    const reviewer = { ...owner, deny: "campaigns.launch" as const };
    expect((await send("POST", "/v1/imports/preview", reviewer, body)).status).toBe(403);
    expect((await send("POST", "/v1/imports", reviewer, body)).status).toBe(403);
    expect((await send("GET", "/v1/companies", reviewer)).status).toBe(200);
    expect((await send("GET", "/v1/imports", reviewer)).status).toBe(200);
    const outsider = { ...owner, deny: "resources.read" as const };
    expect((await send("GET", "/v1/companies", outsider)).status).toBe(403);
    expect((await send("GET", "/v1/imports", outsider)).status).toBe(403);
    expect((await rowsOf(workspaceId)).companies).toEqual([]);
  });

  it("AC-F036-1 a messy CSV: columns guessed from their headers, domains normalised, skipped rows reported with reasons", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const result = await imported(as, csv(MESSY_CSV));
    expect(result).toMatchObject({ rows: 8, companiesAdded: 5, contactsAdded: 3 });
    expect(result.skipped).toEqual([
      { row: 4, part: "company", reason: "invalid_domain" },
      { row: 5, part: "contact", reason: "invalid_email" },
      { row: 6, part: "contact", reason: "invalid_time_zone" },
      { row: 8, part: "company", reason: "duplicate_in_file" },
    ]);
    const { companies: added, contacts: people } = await rowsOf(workspaceId);
    expect(added.map((row) => row.domain).sort()).toEqual([
      "copperleafdigital.example",
      "fieldnotedesign.example",
      "harborandpine.example",
      "kilnandco.example",
      "northwindstudio.example",
    ]);
    const copperleaf = added.find((row) => row.domain === "copperleafdigital.example");
    expect(copperleaf).toMatchObject({
      name: "Copperleaf Digital",
      employees: 40,
      status: "new",
      source: "csv",
      importId: result.id,
      addedBy: as.userId,
    });
    expect(added.find((row) => row.domain === "northwindstudio.example")?.employees).toBe(1200);
    expect(
      people.map((row) => [row.email, row.name, row.title, row.timeZone, row.companyId]).sort(),
    ).toEqual([
      [
        "daniel@northwindstudio.example",
        "Daniel Okafor",
        "Operations\nDirector",
        "America/New_York",
        added.find((row) => row.domain === "northwindstudio.example")?.id,
      ],
      ["james@copperleafdigital.example", "James Holt", "Managing Director", null, copperleaf?.id],
      [
        "priya@copperleafdigital.example",
        "Priya Raman",
        "Head of Finance; billing",
        "Europe/London",
        copperleaf?.id,
      ],
    ]);
    const [record] = await db().forWorkspace(workspaceId).select(imports);
    expect(record).toMatchObject({
      id: result.id,
      source: "csv",
      fileName: "agencies.csv",
      rows: 8,
      mapping: {
        company_name: "Company Name",
        domain: "Website",
        employees: "Employees",
        email: "Work Email",
        first_name: "First name",
        last_name: "Last name",
        title: "Job Title",
        time_zone: "Time zone",
      },
    });
  });

  it("AC-F036-1 the preview shows the guessed mapping, sample values and the outcome, and saves nothing", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const response = await send("POST", "/v1/imports/preview", as, csv(MESSY_CSV));
    expect(response.status).toBe(200);
    const preview = await response.json<Record<string, unknown>>();
    expect(preview).toMatchObject({ rows: 8, companies: 5, contacts: 3 });
    expect(preview.mapping).toEqual({
      company_name: 0,
      domain: 1,
      employees: 2,
      first_name: 3,
      last_name: 4,
      email: 5,
      title: 6,
      time_zone: 7,
    });
    expect((preview.columns as unknown[])[1]).toEqual({
      index: 1,
      header: "Website",
      samples: [
        "https://www.CopperleafDigital.example/about",
        "copperleafdigital.example",
        "northwindstudio.example",
      ],
    });
    expect(await rowsOf(workspaceId)).toEqual({ companies: [], contacts: [] });
    expect(await db().forWorkspace(workspaceId).select(imports)).toEqual([]);
  });

  it("AC-F036-1 a chosen mapping replaces the guess; a wrong one is refused", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const text =
      "Org,Old homepage,Contact email\nKiln and Co,ignored.example,owen@kilnandco.example";
    const guessed = await send("POST", "/v1/imports/preview", as, csv(text));
    expect((await guessed.json<{ mapping: unknown }>()).mapping).toEqual({ email: 2 });
    const chosen = await imported(as, csv(text, { mapping: { company_name: 0, email: 2 } }));
    expect(chosen).toMatchObject({ companiesAdded: 1, contactsAdded: 1 });
    expect((await rowsOf(workspaceId)).companies).toMatchObject([
      { name: "Kiln and Co", domain: "kilnandco.example" },
    ]);
    const twice = await send(
      "POST",
      "/v1/imports",
      as,
      csv(text, { mapping: { domain: 1, email: 1 } }),
    );
    expect(twice.status).toBe(422);
    expect(await twice.json()).toMatchObject({ error: { code: "import.bad_mapping" } });
    const missing = await send("POST", "/v1/imports", as, csv(text, { mapping: { domain: 9 } }));
    expect(missing.status).toBe(422);
    const none = await send("POST", "/v1/imports", as, csv(text, { mapping: { company_name: 0 } }));
    expect(await none.json()).toMatchObject({ error: { code: "import.no_domain_column" } });
    const shown = await send(
      "POST",
      "/v1/imports/preview",
      as,
      csv(text, { mapping: { company_name: 0 } }),
    );
    expect(await shown.json()).toMatchObject({
      companies: 0,
      skipped: [{ row: 1, part: "company", reason: "missing_domain" }],
    });
  });

  it("AC-F036-1 dedupes against the workspace: a second import adds only new people to known companies", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    await imported(as, csv(MESSY_CSV));
    const again = await imported(as, csv(MESSY_CSV));
    expect(again).toMatchObject({ companiesAdded: 0, contactsAdded: 0 });
    expect(again.skipped).toEqual([
      { row: 1, part: "contact", reason: "already_in_workspace" },
      { row: 2, part: "contact", reason: "already_in_workspace" },
      { row: 3, part: "contact", reason: "already_in_workspace" },
      { row: 4, part: "company", reason: "invalid_domain" },
      { row: 5, part: "contact", reason: "invalid_email" },
      { row: 6, part: "contact", reason: "invalid_time_zone" },
      { row: 7, part: "company", reason: "already_in_workspace" },
      { row: 8, part: "company", reason: "duplicate_in_file" },
    ]);
    const more = "Website,Email\nhttps://kilnandco.example,Owen@KilnAndCo.example";
    const joined = await imported(as, csv(more));
    expect(joined).toMatchObject({ companiesAdded: 0, contactsAdded: 1, skipped: [] });
    const { companies: all, contacts: people } = await rowsOf(workspaceId);
    expect(all).toHaveLength(5);
    const kiln = all.find((row) => row.domain === "kilnandco.example");
    expect(people.find((row) => row.email === "owen@kilnandco.example")?.companyId).toBe(kiln?.id);
  });

  it("AC-F036-1 a domain list: domains or addresses, one company each, duplicates and bad entries reported", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const result = await imported(as, {
      source: "domains",
      domains:
        "kilnandco.example\nhttps://www.BlueKettle.example/seo, lumenworks.example\n\nlocalhost\nkilnandco.example",
    });
    expect(result).toMatchObject({ rows: 5, companiesAdded: 3, contactsAdded: 0 });
    expect(result.skipped).toEqual([
      { row: 4, part: "company", reason: "invalid_domain" },
      { row: 5, part: "company", reason: "duplicate_in_file" },
    ]);
    const { companies: added } = await rowsOf(workspaceId);
    expect(added.map((row) => [row.domain, row.name, row.source]).sort()).toEqual([
      ["bluekettle.example", null, "domains"],
      ["kilnandco.example", null, "domains"],
      ["lumenworks.example", null, "domains"],
    ]);
  });

  it("AC-F036-1 refuses an unreadable file, too many rows and a file with no way to a domain, saving nothing", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const open = await send("POST", "/v1/imports", as, csv('Domain\n"kilnandco.example'));
    expect(await open.json()).toMatchObject({ error: { code: "import.csv_unreadable" } });
    const long = [
      "Domain",
      ...Array.from({ length: IMPORT_FILE_ROWS_MAX + 1 }, (_, at) => `c${String(at)}.example`),
    ];
    const tooMany = await send("POST", "/v1/imports", as, csv(long.join("\n")));
    expect(tooMany.status).toBe(422);
    expect(await tooMany.json()).toMatchObject({ error: { code: "import.too_many_rows" } });
    const noDomain = await send("POST", "/v1/imports", as, csv("Name,Title\nOwen,Founder"));
    expect(await noDomain.json()).toMatchObject({ error: { code: "import.no_domain_column" } });
    expect(await rowsOf(workspaceId)).toEqual({ companies: [], contacts: [] });
  });

  it("AC-F036-1 a long file is saved whole, in statements D1 accepts", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const count = IMPORT_ROWS_MAX;
    const lines = Array.from(
      { length: count },
      (_, at) =>
        `Agency ${String(at)},agency${String(at)}.example,P ${String(at)},p@agency${String(at)}.example,UTC`,
    );
    const result = await imported(
      as,
      csv(["Company,Domain,Name,Email,Time zone", ...lines].join("\n")),
    );
    expect(result).toMatchObject({
      rows: count,
      companiesAdded: count,
      contactsAdded: count,
      skipped: [],
    });
    const { companies: added, contacts: people } = await rowsOf(workspaceId);
    expect(added).toHaveLength(count);
    expect(people).toHaveLength(count);
  });
});
