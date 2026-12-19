// CR-124: a company's account over the API. It answers what we told the
// company, its people by domain, who introduced whom, the notes with their
// versions and the threads. People and agents add, edit and remove
// commitments, notes and relationships. A private mailbox's commitments
// reach only those who may read it, in the API and in other drafts.
import type { Id } from "@ce/core/ids";
import { accountCommitments, and, companies, eq, resourceScopes } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  api,
  connectedSmtp,
  db,
  provisionedWorkspace,
  replyFrom,
  settle,
  useAccounts,
  writeTo,
} from "./fixtures/accounts.ts";
import { accountSource } from "./source.ts";

useAccounts();

const OWNER = "usr_owner";

interface Account {
  domain: string;
  people: { domain: string | null; people: { id: string; email: string | null }[] }[];
  relationships: { id: string; kind: string; contactId: string; relatedContactId: string }[];
  commitments: { id: string; kind: string; text: string; value: unknown; source: string }[];
  notes: { id: string; text: string; version: number; versions: { version: number }[] }[];
  threads: { threadId: string; subject: string }[];
}

async function quotedAccount() {
  const { workspaceId } = await provisionedWorkspace();
  const mailbox = await connectedSmtp(workspaceId);
  const domain = `acme-${crypto.randomUUID().slice(0, 8)}.example`;
  const raj = { name: "Raj Patel", address: `raj@${domain}` };
  const ana = { name: "Ana Lee", address: `ana@${domain}` };
  const sent = await writeTo(mailbox, raj, "Hi Raj,\n\nIt is $49 per user per month.\n\nA call?");
  await replyFrom(mailbox, sent, raj, "Copying Ana.", [ana]);
  await settle(workspaceId);
  const [firm] = await db()
    .forWorkspace(workspaceId)
    .select(companies, { where: eq(companies.domain, domain) });
  const companyId = firm?.id ?? "";
  const path = `/v1/companies/${companyId}/account`;
  return { workspaceId, mailbox, domain, companyId, path, owner: { workspaceId, userId: OWNER } };
}

async function json<T>(response: Response, status: number): Promise<T> {
  expect(response.status, await response.clone().text()).toBe(status);
  return await response.json<T>();
}

describe("the account API", () => {
  it("CR-124 answers what we told the company, its people by domain, introductions and threads", async () => {
    const { path, domain, owner } = await quotedAccount();
    const account = await json<Account>(await api("GET", path, owner), 200);
    expect(account.domain).toBe(domain);
    expect(account.people.map((group) => [group.domain, group.people.map((p) => p.email)])).toEqual(
      [[domain, [`raj@${domain}`, `ana@${domain}`]]],
    );
    const [raj, ana] = account.people[0]?.people ?? [];
    expect(account.relationships).toMatchObject([
      { kind: "introduced_by", contactId: ana?.id, relatedContactId: raj?.id },
    ]);
    expect(account.commitments).toMatchObject([
      {
        kind: "price",
        text: "It is $49 per user per month.",
        value: { type: "price", currency: "USD", amount: 49, period: "user/month" },
        source: "extracted",
      },
    ]);
    expect(account.threads.map((thread) => thread.subject)).toEqual(["Supplier payments"]);
    const stranger = { workspaceId: (await provisionedWorkspace()).workspaceId, userId: OWNER };
    expect((await api("GET", path, stranger)).status).toBe(404);
  });

  it("CR-124 people and agents add, edit and remove commitments, reading the value from the text", async () => {
    const { path, owner } = await quotedAccount();
    const account = await json<Account>(await api("GET", path, owner), 200);
    const ana = account.people[0]?.people[1];
    const added = await json<{ id: string; value: unknown; contactId: string; source: string }>(
      await api("POST", `${path}/commitments`, owner, {
        kind: "discount",
        text: "15% off for a yearly plan",
        contactId: ana?.id,
      }),
      201,
    );
    expect(added).toMatchObject({
      value: { type: "discount", percent: 15 },
      contactId: ana?.id,
      source: "manual",
    });
    const changed = await json<{ text: string; value: unknown; changedBy: string }>(
      await api("PATCH", `${path}/commitments/${added.id}`, owner, { text: "20% off yearly" }),
      200,
    );
    expect(changed).toMatchObject({ value: { type: "discount", percent: 20 }, changedBy: OWNER });
    const elsewhere = await quotedAccount();
    const wrongPerson = await api("POST", `${path}/commitments`, owner, {
      kind: "promise",
      text: "We will include onboarding.",
      contactId: (await json<Account>(await api("GET", elsewhere.path, elsewhere.owner), 200))
        .people[0]?.people[0]?.id,
    });
    expect(wrongPerson.status).toBe(422);
    expect((await api("DELETE", `${path}/commitments/${added.id}`, owner)).status).toBe(200);
    expect((await api("DELETE", `${path}/commitments/${added.id}`, owner)).status).toBe(404);
  });

  it("CR-139 an edit that leaves the words alone keeps the confirmed figure and the address", async () => {
    const { path, owner, workspaceId, domain } = await quotedAccount();
    const account = await json<Account>(await api("GET", path, owner), 200);
    const quoted = account.commitments[0];
    const figure = { type: "price" as const, currency: "EUR", amount: 45, period: "user/month" };
    await db()
      .forWorkspace(workspaceId)
      .update(accountCommitments, { value: figure }, eq(accountCommitments.id, quoted?.id ?? ""));
    const changed = await json<{ value: unknown; toAddress: string | null }>(
      await api("PATCH", `${path}/commitments/${quoted?.id ?? ""}`, owner, { saidAt: 1 }),
      200,
    );
    expect(changed).toMatchObject({ value: figure, toAddress: `raj@${domain}` });
    const reworded = await json<{ value: unknown }>(
      await api("PATCH", `${path}/commitments/${quoted?.id ?? ""}`, owner, {
        text: "It is $59 per user per month.",
      }),
      200,
    );
    expect(reworded.value).toMatchObject({ amount: 59, currency: "USD" });
  });

  it("CR-124 keeps every version of a note with who saved it, and refuses a stale edit", async () => {
    const { path, owner } = await quotedAccount();
    const note = await json<{ id: string; version: number }>(
      await api("POST", `${path}/notes`, owner, { text: "Raj is the champion." }),
      201,
    );
    await json(
      await api("PATCH", `${path}/notes/${note.id}`, owner, {
        text: "Raj is the champion; Ana signs.",
        version: 1,
      }),
      200,
    );
    const stale = await api("PATCH", `${path}/notes/${note.id}`, owner, { text: "x", version: 1 });
    expect(stale.status).toBe(409);
    const account = await json<Account>(await api("GET", path, owner), 200);
    expect(account.notes).toMatchObject([
      { text: "Raj is the champion; Ana signs.", version: 2, versions: [{ version: 1 }] },
    ]);
    expect((await api("DELETE", `${path}/notes/${note.id}`, owner)).status).toBe(200);
    expect((await json<Account>(await api("GET", path, owner), 200)).notes).toEqual([]);
  });

  it("CR-124 records who reports to whom once, between people at the company", async () => {
    const { path, owner } = await quotedAccount();
    const [raj, ana] =
      (await json<Account>(await api("GET", path, owner), 200)).people[0]?.people ?? [];
    const body = { kind: "reports_to", contactId: raj?.id, relatedContactId: ana?.id };
    const link = await json<{ id: string }>(
      await api("POST", `${path}/relationships`, owner, body),
      201,
    );
    expect((await api("POST", `${path}/relationships`, owner, body)).status).toBe(409);
    const self = { ...body, relatedContactId: raj?.id };
    expect((await api("POST", `${path}/relationships`, owner, self)).status).toBe(422);
    expect((await api("DELETE", `${path}/relationships/${link.id}`, owner)).status).toBe(200);
  });

  it("CR-124 a private mailbox's commitments reach only those who may read it", async () => {
    const { workspaceId, mailbox, path, companyId, owner } = await quotedAccount();
    await db()
      .forWorkspace(workspaceId)
      .update(
        resourceScopes,
        { scope: "personal" },
        and(
          eq(resourceScopes.resourceType, "mailbox"),
          eq(resourceScopes.resourceId, mailbox.mailboxId),
        ),
      );
    await json(
      await api("POST", `${path}/commitments`, owner, { kind: "term", text: "Net 30" }),
      201,
    );
    const colleague = { workspaceId, userId: "usr_colleague" };
    const theirs = await json<Account>(await api("GET", path, colleague), 200);
    expect(theirs.commitments.map((row) => row.text)).toEqual(["Net 30"]);
    expect(theirs.relationships).toEqual([]);
    expect(theirs.threads).toEqual([]);
    const mine = await json<Account>(await api("GET", path, owner), 200);
    expect(mine.commitments).toHaveLength(2);
    const extracted = mine.commitments.find((row) => row.source === "extracted");
    const removal = await api("DELETE", `${path}/commitments/${extracted?.id ?? ""}`, colleague);
    expect(removal.status).toBe(404);

    const other = await connectedSmtp(workspaceId);
    const layer = await accountSource({
      repository: db().forWorkspace(workspaceId),
      workspaceId,
      mailboxId: other.mailboxId,
      threadId: "thr_none",
      contactId: null,
      companyId: companyId as Id<"co">,
      prospectAddress: "someone@example.com",
      questions: [],
    });
    expect(layer?.commitments.map((row) => row.text)).toEqual(["Net 30"]);
    expect(layer?.relationships).toEqual([]);
  });
});
