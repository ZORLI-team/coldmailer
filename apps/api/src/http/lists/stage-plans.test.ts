// CR-230: an index answers the lists and counts by stage, and the search index
// a text that few rows have.
import { env } from "cloudflare:workers";
import { newId } from "@ce/core/ids";
import { companies, companySearch, contacts, countAll, createDatabase, personSearch } from "@ce/db";
import { beforeAll, describe, expect, it } from "vitest";
import { migrate } from "../../events/fixtures/database.ts";
import { COMPANIES } from "../../features/import/companies.ts";
import { stepsOf, wide } from "./fixtures/plans.ts";
import { listRead } from "./index.ts";

const workspace = createDatabase(env.DB).forWorkspace(newId("ws"));
beforeAll(async () => {
  await migrate(env.DB);
});

describe("stages and search (CR-230)", () => {
  it("companies and people of a stage, and how many, come from the index of stages", async () => {
    const read = listRead(COMPANIES, { limit: 1, stage: "not_a_fit" });
    const [firms = "", ...more] = await stepsOf(workspace.select(companies, read));
    expect(firms).toMatch(/companies_workspace_stage \(workspace_id=\? AND stage=\?\)$/);
    expect(more).toEqual([]);
    for (const table of [companies, contacts])
      expect(
        await stepsOf(
          workspace.aggregate(
            table,
            { stage: table.stage, count: countAll },
            { groupBy: [table.stage] },
          ),
        ),
      ).toEqual([expect.stringMatching(/USING COVERING INDEX \w+_workspace_stage/)]);
  });

  it("a text few have reads only the rows the search index finds", async () => {
    // With the statistics of a table that has grown, which the hourly job keeps.
    await env.DB.batch([
      env.DB.prepare(
        `insert into companies (workspace_id, created_at, updated_at, id, domain, status, source, added_by)
         with recursive n(i) as (select 1 union all select i + 1 from n where i < 2000)
         select ?, 1, 1, 'co_' || i, i || '.example', 'new', 'csv', 'test' from n`,
      ).bind(workspace.workspaceId),
      env.DB.prepare(
        `insert into contacts (workspace_id, created_at, updated_at, id, company_id, status, added_by)
         select workspace_id, 1, 1, 'ct_' || id, id, 'new', 'test' from companies`,
      ),
      env.DB.prepare("ANALYZE"),
    ]);
    const firms = await stepsOf(
      workspace.select(companies, { where: await companySearch(workspace, "copperleaf") }),
    );
    const people = await stepsOf(
      workspace.select(contacts, { where: await personSearch(workspace, "copperleaf") }),
    );
    for (const lines of [firms, people]) {
      expect(lines.join("\n")).toMatch(/SCAN \w+_search VIRTUAL TABLE INDEX/);
      expect([...wide(lines, "companies"), ...wide(lines, "contacts")]).toEqual([]);
    }
  });
});
