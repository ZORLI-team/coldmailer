// CR-230: the statistics SQLite chooses indexes by follow a table that has grown.
import { newId } from "@ce/core/ids";
import { MS_PER_HOUR, MS_PER_MINUTE } from "@ce/core/time";
import { companies, eq } from "@ce/db";
import { env } from "cloudflare:workers";
import { beforeAll, expect, it } from "vitest";
import { migrate } from "../events/fixtures/database.ts";
import { testRuntime } from "../events/fixtures/runtime.ts";
import { refreshStatistics } from "./table-statistics.ts";

beforeAll(() => migrate(env.DB));

const ROWS = 2_000;

const counted = async () => {
  const { results } = await env.DB.prepare(
    "select idx from sqlite_stat1 where tbl = 'companies'",
  ).all();
  return results.length;
};

it("CR-230 counts a grown table again at the top of the hour only", async () => {
  const { runtime, clock } = testRuntime();
  const workspace = runtime.db.forWorkspace(newId("ws"));
  await env.DB.prepare(
    `insert into companies (workspace_id, created_at, updated_at, id, domain, status, source, added_by)
     with recursive n(i) as (select 1 union all select i + 1 from n where i < ?)
     select ?, 1, 1, 'co_' || i, i || '.example', 'new', 'csv', 'test' from n`,
  )
    .bind(ROWS, workspace.workspaceId)
    .run();
  await workspace.select(companies, { where: eq(companies.industry, "Design") });
  clock.advance(MS_PER_HOUR - (runtime.now() % MS_PER_HOUR) + MS_PER_MINUTE);
  expect(await refreshStatistics(runtime)).toBe(false);
  expect(await counted()).toBe(0);
  clock.advance(MS_PER_HOUR - MS_PER_MINUTE);
  expect(await refreshStatistics(runtime)).toBe(true);
  expect(await counted()).toBeGreaterThan(0);
});
