// CR-139: importing a name-only person again adds nobody, and an archived
// company takes no one in (its rows are skipped with the reason).
import { companies, contacts, eq } from "@ce/db";
import { describe, expect, it } from "vitest";
import { db, imported, member, provisionedWorkspace, useMailboxesApi } from "./fixtures/imports.ts";

useMailboxesApi();

const csv = (text: string) => ({ source: "csv", csv: text, fileName: "people.csv" });
const FILE = ["Website,Contact name", "kilnandco.example,Owen Price"].join("\r\n");

describe("importing again", () => {
  it("CR-139 a person with no address already at the company is not added twice", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    expect(await imported(as, csv(FILE))).toMatchObject({ contactsAdded: 1 });
    const again = await imported(as, csv(FILE.replace("Owen Price", "owen price ")));
    expect(again).toMatchObject({ contactsAdded: 0 });
    expect(again.skipped).toEqual([{ row: 1, part: "contact", reason: "already_in_workspace" }]);
    expect(await db().forWorkspace(workspaceId).select(contacts)).toHaveLength(1);
  });

  it("CR-139 an archived company's rows are skipped, not hidden inside it", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    await imported(as, csv(FILE));
    const data = db();
    await data.batch([
      data
        .forWorkspace(workspaceId)
        .update(companies, { archivedAt: Date.now() }, eq(companies.domain, "kilnandco.example")),
    ]);
    const again = await imported(as, csv(FILE.replace("Owen Price", "Ada Lane")));
    expect(again).toMatchObject({ contactsAdded: 0 });
    expect(again.skipped).toEqual([{ row: 1, part: "company", reason: "company_archived" }]);
  });

  it("CR-223 the same person written twice in one file is added once", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const twice = `${FILE}\r\nkilnandco.example,owen price `;
    const outcome = await imported(member(workspaceId), csv(twice));
    expect(outcome).toMatchObject({ contactsAdded: 1 });
    expect(await db().forWorkspace(workspaceId).select(contacts)).toHaveLength(1);
  });
});
