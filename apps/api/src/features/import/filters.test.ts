// T-047: what an import drops (AC-F036-2), in the Workers pool against
// local D1: addresses on the account-wide suppression list, and companies
// whose domain a do-not-contact list holds.
import { companies, contacts } from "@ce/db";
import { describe, expect, it } from "vitest";
import { doNotContactLists } from "./dnc.ts";
import {
  db,
  imported,
  member,
  MESSY_CSV,
  provisionedWorkspace,
  suppressed,
  useMailboxesApi,
} from "./fixtures/imports.ts";

useMailboxesApi();

const csv = (text: string) => ({ source: "csv", csv: text, fileName: "agencies.csv" });

async function rowsOf(workspaceId: string) {
  const workspace = db().forWorkspace(workspaceId);
  return {
    companies: await workspace.select(companies),
    contacts: await workspace.select(contacts),
  };
}

describe("what an import drops", () => {
  it("AC-F036-2 drops addresses on the suppression list, from any workspace, keeping their companies", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const other = await provisionedWorkspace();
    await suppressed(other.workspaceId, "Priya@copperleafdigital.example");
    const as = member(workspaceId);
    const result = await imported(as, csv(MESSY_CSV));
    expect(result).toMatchObject({ companiesAdded: 5, contactsAdded: 2 });
    expect(result.skipped).toContainEqual({ row: 1, part: "contact", reason: "suppressed" });
    const { contacts: people } = await rowsOf(workspaceId);
    expect(people.map((row) => row.email)).not.toContain("priya@copperleafdigital.example");
  });

  it("AC-F036-2 drops companies on a do-not-contact list, with their people", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const remove = doNotContactLists.define({
      name: "test-dnc",
      blocked: (_workspace, domains) =>
        Promise.resolve(
          new Set(domains.filter((domain) => domain === "copperleafdigital.example")),
        ),
    });
    try {
      const result = await imported(member(workspaceId), csv(MESSY_CSV));
      expect(result).toMatchObject({ companiesAdded: 4, contactsAdded: 1 });
      expect(result.skipped.slice(0, 2)).toEqual([
        { row: 1, part: "company", reason: "do_not_contact" },
        { row: 2, part: "company", reason: "do_not_contact" },
      ]);
      const { companies: added } = await rowsOf(workspaceId);
      expect(added.map((row) => row.domain)).not.toContain("copperleafdigital.example");
    } finally {
      remove();
    }
  });
});
