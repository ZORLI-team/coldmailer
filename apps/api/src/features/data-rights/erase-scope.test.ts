// CR-139 (AC-F052-2): deleting a person removes what is theirs, not other
// people's: a thread they were only copied on stays, and an introduction
// that names someone with their first name at another company stays.
import { newId } from "@ce/core/ids";
import {
  accountIntroductions,
  accountNotes,
  accountNoteVersions,
  eq,
  followUps,
  messages,
  researchBriefs,
  threadParticipants,
  threads,
} from "@ce/db";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { db } from "../mailboxes/fixtures/mailboxes-api.ts";
import {
  eventsOf,
  exported,
  member,
  mentions,
  provisionedWorkspace,
  send,
  useDataRights,
} from "./fixtures/data-rights.ts";
import { seededCompany, seededPeople, seededPerson } from "./fixtures/people.ts";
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

  it("CR-223 what others wrote about them goes too: notes and versions, briefs, follow-ups and finished exports", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const company = await seededCompany(workspaceId);
    const dana = await seededPerson(workspaceId, company, "Dana Okafor");
    const as = member(workspaceId);
    const data = db();
    const scoped = data.forWorkspace(workspaceId);
    const { companyId } = company;
    const by = { changedBy: "test" };
    const [about, other] = [newId("acn"), newId("acn")];
    const brief = {
      ...{ companyId, run: 1, savedRun: 1, runId: newId("cor"), personaId: newId("prs") },
      ...{ personaVersion: 1, status: "completed" as const, needsReview: false, pages: [] },
      ...{ brief: `${dana.name} runs finance.`, facts: null, startedAt: 1 },
    };
    await data.batch([
      scoped.insert(accountNotes, [
        { ...by, id: about, companyId, text: "They like short emails.", version: 2 },
        { ...by, id: other, companyId, text: "Pays by invoice.", version: 1 },
      ]),
      scoped.insert(accountNoteVersions, [
        { ...by, noteId: about, version: 1, text: `${dana.name} likes short emails.` },
        { ...by, noteId: about, version: 2, text: "They like short emails." },
        { ...by, noteId: other, version: 1, text: "Pays by invoice." },
      ]),
      scoped.insert(researchBriefs, brief),
      data.forInstance().insert(followUps, {
        ...{ threadId: dana.threadId, threadWorkspaceId: workspaceId, mailboxId: MAILBOX.id },
        ...{ messageId: dana.messageIds[0] ?? "", contactId: dana.contactId },
        ...{ dueOn: "2100-01-10", dueAt: 1 },
      }),
    ]);
    const { id } = await (await send("POST", "/v1/exports", as)).json<{ id: string }>();
    const [event] = await eventsOf(workspaceId, "export.requested");
    if (event === undefined) throw new Error("no export.requested");
    await exported(event);
    const file = `exports/${workspaceId}/${id}.zip`;
    expect(await env.BLOBS.get(file)).not.toBeNull();

    const deleted = await send("POST", "/v1/people/delete", as, { email: dana.email });
    expect(deleted.status, await deleted.clone().text()).toBe(200);
    expect(await mentions(workspaceId, [dana.name, dana.email, dana.threadId])).toEqual([]);
    const versions = await scoped.select(accountNoteVersions);
    expect(versions.map((each) => each.text).sort()).toEqual([
      "Pays by invoice.",
      "They like short emails.",
    ]);
    expect(await scoped.select(researchBriefs)).toMatchObject([{ companyId, brief: null }]);
    expect(await env.BLOBS.get(file)).toBeNull();
    const [view] = await (
      await send("GET", "/v1/exports", as)
    )
      .json<{ items: { file: string | null }[] }>()
      .then(({ items }) => items);
    expect(view?.file).toBe("gone");
  });
});
