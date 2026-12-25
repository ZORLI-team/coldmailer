// CR-139 (AC-F052-2): deleting a person removes what is theirs, not other
// people's: a thread they were only copied on stays, and an introduction
// that names someone with their first name at another company stays.
import { newId } from "@ce/core/ids";
import { accountIntroductions, eq, messages, threadParticipants, threads } from "@ce/db";
import { describe, expect, it } from "vitest";
import { db } from "../mailboxes/fixtures/mailboxes-api.ts";
import { member, provisionedWorkspace, send, useDataRights } from "./fixtures/data-rights.ts";
import { seededCompany, seededPeople } from "./fixtures/people.ts";
import { MAILBOX } from "./fixtures/rows.ts";

useDataRights();

describe("what deleting a person leaves", () => {
  it("CR-139 keeps a thread they were only copied on, and a namesake introduced at another company", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const company = await seededCompany(workspaceId);
    const [dana, lee] = await seededPeople(workspaceId, company, ["Dana Okafor", "Lee Park"]);
    if (dana === undefined || lee === undefined) throw new Error("not seeded");
    const database = db();
    const workspace = database.forWorkspace(workspaceId);
    const [first] = lee.messageIds;
    const elsewhere = newId("co");
    await database.batch([
      workspace.update(
        messages,
        { addresses: { to: [lee.email], cc: [dana.email] } },
        eq(messages.id, first ?? ""),
      ),
      workspace.insert(threadParticipants, {
        threadId: lee.threadId,
        mailboxId: MAILBOX.id,
        address: dana.email,
        role: "cc",
      }),
      workspace.insert(accountIntroductions, {
        companyId: elsewhere,
        name: "Dana",
        nameKey: "dana",
        introducedBy: newId("ct"),
        threadId: null,
        messageId: null,
        mailboxId: null,
      }),
    ]);

    const response = await send("POST", "/v1/people/delete", member(workspaceId), {
      email: dana.email,
    });
    expect(response.status, await response.clone().text()).toBe(200);
    expect(await response.json()).toMatchObject({ threads: 1, messages: 2 });
    const kept = await workspace.select(threads, { where: eq(threads.id, lee.threadId) });
    expect(kept).toHaveLength(1);
    const keptMessages = await workspace.select(messages, {
      where: eq(messages.threadId, lee.threadId),
    });
    expect(keptMessages).toHaveLength(lee.messageIds.length);
    const introductions = await workspace.select(accountIntroductions, {
      where: eq(accountIntroductions.companyId, elsewhere),
    });
    expect(introductions).toHaveLength(1);
  });
});
