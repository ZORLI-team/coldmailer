// T-065: what the data rights feature asks of the scoped repository
// (AC-F052-1, AC-F052-2): every table with workspace rows by name, the
// write order of rows for paging, and "mentions any of these" with the
// values bound as one parameter and the workspace filter kept (AC-F004-1).
import { newId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import {
  containsAny,
  createDatabase,
  rowOrder,
  webhookDeliveries,
  workspaceTables,
} from "../src/index.ts";
import { stubD1 } from "./stub-d1.ts";

const WS = newId("ws");
const scoped = createDatabase(stubD1().d1, { now: () => 0 }).forWorkspace(WS);

describe("data rights helpers", () => {
  it("AC-F052-1 lists every scoped table once, by its SQL name, sorted", () => {
    const names = workspaceTables().map((table) => table.name);
    expect(names).toEqual([...names].sort());
    expect(new Set(names).size).toBe(names.length);
    for (const name of [
      "contacts",
      "messages",
      "audit_log",
      "data_exports",
      "persona_agent_conversations",
    ])
      expect(names).toContain(name);
  });

  it("AC-F052-2 finds rows mentioning any value, ignoring case, in one bound parameter", () => {
    const query = scoped
      .select(webhookDeliveries, {
        where: containsAny(webhookDeliveries.body, ["thr_1", "Dana@Acme.example"]),
        orderBy: [rowOrder],
      })
      .toSQL();
    expect(query.sql).toContain(
      'exists (select 1 from json_each(?) where instr(lower("webhook_deliveries"."body"), lower(value)) > 0)',
    );
    expect(query.sql).toContain('"webhook_deliveries"."workspace_id" = ?');
    expect(query.sql).toContain("order by rowid");
    expect(query.params).toEqual([WS, JSON.stringify(["thr_1", "Dana@Acme.example"])]);
  });
});
