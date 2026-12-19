// CR-139: two batches can plan a contact for the same new address at once.
// Only the first contact is written, so rows the second batch wrote with
// its own contact id are pointed at the contact the address really has.
// Against local D1, with fake values only.
import { newId } from "@ce/core/ids";
import { accountCommitments, companies, contacts, type ScopedQuery } from "@ce/db";
import { describe, expect, it } from "vitest";
import { db, provisionedWorkspace, useAccounts } from "./fixtures/accounts.ts";
import { planPeople, settleInvented } from "./people.ts";

useAccounts();

describe("a contact two batches plan at once", () => {
  it("CR-139 rows written with the losing batch's contact id name the contact that was kept", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const database = db();
    const rows = database.forWorkspace(workspaceId);
    const domain = `acme-${crypto.randomUUID().slice(0, 8)}.example`;
    const address = `raj@${domain}`;
    const companyId = newId("co");
    const person = {
      companyId,
      email: address,
      name: null,
      firstName: null,
      title: null,
      timeZone: null,
      status: "new" as const,
      importId: null,
      addedBy: "system",
    };
    await database.batch([
      rows.insert(companies, {
        id: companyId,
        name: "Acme",
        domain,
        employees: null,
        industry: null,
        location: null,
        status: "new",
        source: "mail",
        importId: null,
        addedBy: "system",
      }),
    ]);
    const batch: ScopedQuery<unknown>[] = [];
    const add = (query: ScopedQuery<unknown>) => batch.push(query);
    const plan = await planPeople(rows, add, {
      addresses: [address],
      makeCompanyFor: null,
      names: new Map(),
    });
    const guessed = plan.contactIds.get(address) ?? "";
    // The other batch adds the address first.
    const kept = newId("ct");
    await database.batch([rows.insert(contacts, { id: kept, ...person })]);
    add(
      rows.insert(accountCommitments, {
        id: newId("cmt"),
        companyId,
        kind: "promise",
        text: "We'll throw in priority support.",
        value: null,
        contactId: guessed,
        toAddress: address,
        saidAt: 1,
        threadId: null,
        messageId: null,
        mailboxId: null,
        source: "extracted",
        changedBy: "system",
        dedupeKey: "race",
      }),
    );
    settleInvented(rows, add, plan);
    const [first, ...others] = batch;
    if (first === undefined) throw new Error("the plan wrote nothing");
    await database.batch([first, ...others]);
    expect((await rows.select(contacts)).map((row) => row.id)).toEqual([kept]);
    const [commitment] = await rows.select(accountCommitments);
    expect(commitment?.contactId).toBe(kept);
  });
});
