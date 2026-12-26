// CR-131, CR-186: what an agent names in a message we sent as a commitment
// the fixed rules missed, such as the usual discount, is kept as a
// suggestion that reply drafts never read until a person keeps one. Keep,
// with corrections, makes a normal commitment, Dismiss forgets it for good,
// and a private mailbox's suggestions stay with its readers. Against local
// D1 and R2 and the fake mail servers, with fake values only.
import {
  accountCommitments,
  accountCommitmentSuggestions,
  and,
  companies,
  eq,
  resourceScopes,
} from "@ce/db";
import { describe, expect, it } from "vitest";
import { accountSource } from "./source.ts";
import { knownOf } from "./suggest-message.ts";
import {
  api,
  connectedSmtp,
  db,
  provisionedWorkspace,
  suggestFrom,
  useAccounts,
  writeTo,
} from "./fixtures/accounts.ts";

useAccounts();

const OWNER = "usr_owner";
const USUAL =
  "Hi Raj,\n\nThe Team plan is $49 per user per month. As agreed on the call, the usual discount applies to your first order. We'll throw in priority support.\n\nWorth a short call?";

const DISCOUNT = {
  kind: "discount",
  text: "the usual discount applies to your first order",
  value: null,
} as const;

interface Suggestion {
  id: string;
  kind: string;
  text: string;
  value: unknown;
  status: string;
  origin: string;
  contactId: string | null;
}

async function json<T>(response: Response, status: number): Promise<T> {
  expect(response.status, await response.clone().text()).toBe(status);
  return await response.json<T>();
}

async function sentTo(body: string, commitments: Parameters<typeof suggestFrom>[3] = [DISCOUNT]) {
  const { workspaceId } = await provisionedWorkspace();
  const mailbox = await connectedSmtp(workspaceId);
  const domain = `acme-${crypto.randomUUID().slice(0, 8)}.example`;
  const raj = { name: "Raj Patel", address: `raj@${domain}` };
  await suggestFrom(mailbox, await writeTo(mailbox, raj, body), body, commitments);
  const [firm] = await db()
    .forWorkspace(workspaceId)
    .select(companies, { where: eq(companies.domain, domain) });
  const companyId = firm?.id ?? "";
  return {
    workspaceId,
    mailbox,
    raj,
    companyId,
    path: `/v1/companies/${companyId}/account`,
    owner: { workspaceId, userId: OWNER },
  };
}

describe("suggested commitments", () => {
  it("CR-131 a promise the rules miss is suggested from the message we sent, and drafts ignore it", async () => {
    const t = await sentTo(USUAL);
    const rows = await db().forWorkspace(t.workspaceId).select(accountCommitmentSuggestions);
    expect(rows).toMatchObject([
      {
        kind: "discount",
        text: "the usual discount applies to your first order",
        status: "suggested",
        origin: "agent",
        promptVersion: null,
        mailboxId: t.mailbox.mailboxId,
      },
    ]);
    expect(rows[0]?.contactId).toMatch(/^ct_/);
    // Reply drafts and the checker read commitments only.
    const layer = await accountSource({
      repository: db().forWorkspace(t.workspaceId),
      companyId: t.companyId,
      mailboxId: t.mailbox.mailboxId,
    } as Parameters<typeof accountSource>[0]);
    expect(layer?.commitments.map((each) => each.text).join(" ")).not.toContain("usual discount");
    const account = await json<{ suggestions: Suggestion[] }>(
      await api("GET", t.path, t.owner),
      200,
    );
    expect(account.suggestions).toMatchObject([{ kind: "discount", status: "suggested" }]);
  });

  it("CR-131 what the rules caught, an existing commitment, words not in the message and repeats are never suggested", async () => {
    const t = await sentTo(USUAL, [
      { kind: "price", text: "The Team plan is $49 per user per month.", value: null },
      {
        kind: "price",
        text: "Team plan pricing",
        value: { type: "price", currency: "USD", amount: 49, period: "user/month" },
      },
      { kind: "promise", text: "We will give you a free year.", value: null },
      { kind: "discount", text: "the usual discount applies to your first order", value: null },
      { kind: "discount", text: "The usual discount applies to your first order.", value: null },
    ]);
    const rows = await db().forWorkspace(t.workspaceId).select(accountCommitmentSuggestions);
    expect(rows.map((row) => row.text)).toEqual(["the usual discount applies to your first order"]);
  });

  it("CR-131 Keep makes a normal commitment with the corrections, and Dismiss forgets one for good", async () => {
    const t = await sentTo(USUAL.replace("We'll throw in", "We'll add in"), [
      { kind: "discount", text: "the usual discount applies to your first order", value: null },
      { kind: "promise", text: "We'll throw in priority support", value: null },
    ]);
    const listed = await json<{ items: Suggestion[] }>(
      await api("GET", `${t.path}/suggestions`, t.owner),
      200,
    );
    expect(listed.items.map((each) => each.text)).toEqual([
      "the usual discount applies to your first order",
    ]);
    const [usual] = listed.items;
    const kept = await json<{
      commitment: { id: string; kind: string; text: string; value: unknown; source: string };
      suggestion: Suggestion;
    }>(
      await api("POST", `${t.path}/suggestions/${usual?.id ?? ""}/confirm`, t.owner, {
        text: "The usual discount (10% off) applies to your first order.",
      }),
      200,
    );
    expect(kept.commitment).toMatchObject({
      kind: "discount",
      text: "The usual discount (10% off) applies to your first order.",
      value: { type: "discount", percent: 10 },
      source: "extracted",
    });
    expect(kept.suggestion).toMatchObject({ status: "kept" });
    const again = await api("POST", `${t.path}/suggestions/${usual?.id ?? ""}/dismiss`, t.owner);
    expect(again.status).toBe(409);
    const account = await json<{ suggestions: Suggestion[]; commitments: { id: string }[] }>(
      await api("GET", t.path, t.owner),
      200,
    );
    expect(account.suggestions).toEqual([]);
    expect(account.commitments.map((each) => each.id)).toContain(kept.commitment.id);
  });

  it("CR-131 a dismissed suggestion is kept as dismissed and never suggested again from the same words", async () => {
    const t = await sentTo(USUAL);
    const [row] = await db().forWorkspace(t.workspaceId).select(accountCommitmentSuggestions);
    const dismissed = await json<Suggestion>(
      await api("POST", `${t.path}/suggestions/${row?.id ?? ""}/dismiss`, t.owner),
      200,
    );
    expect(dismissed).toMatchObject({ status: "dismissed" });
    const again = await writeTo(t.mailbox, t.raj, USUAL, "Again");
    await suggestFrom(t.mailbox, again, USUAL, [DISCOUNT]);
    const rows = await db().forWorkspace(t.workspaceId).select(accountCommitmentSuggestions);
    expect(rows.map((each) => each.status)).toEqual(["dismissed"]);
  });

  it("CR-131 a private mailbox's suggestions are its readers' only", async () => {
    const t = await sentTo(USUAL);
    await db()
      .forWorkspace(t.workspaceId)
      .update(
        resourceScopes,
        { scope: "personal" },
        and(
          eq(resourceScopes.resourceType, "mailbox"),
          eq(resourceScopes.resourceId, t.mailbox.mailboxId),
        ),
      );
    const colleague = { workspaceId: t.workspaceId, userId: "usr_colleague" };
    const theirs = await json<{ items: Suggestion[] }>(
      await api("GET", `${t.path}/suggestions`, colleague),
      200,
    );
    expect(theirs.items).toEqual([]);
    const [row] = await db().forWorkspace(t.workspaceId).select(accountCommitmentSuggestions);
    const keep = await api("POST", `${t.path}/suggestions/${row?.id ?? ""}/confirm`, colleague, {});
    expect(keep.status).toBe(404);
    const mine = await json<{ items: Suggestion[] }>(
      await api("GET", `${t.path}/suggestions`, t.owner),
      200,
    );
    expect(mine.items).toHaveLength(1);
  });

  it("CR-139 a teammate's private mailbox's suggestions are not among what is known elsewhere", async () => {
    const t = await sentTo(USUAL);
    const repository = db().forWorkspace(t.workspaceId);
    const known = async () =>
      (await knownOf(repository, t.companyId, t.mailbox.mailboxId)).map(({ text }) => text);
    expect(await known()).toContain(DISCOUNT.text);
    await repository.update(accountCommitmentSuggestions, { mailboxId: "mbx_private" });
    expect(await known()).not.toContain(DISCOUNT.text);
  });

  it("CR-223 a suggestion dismissed in the same moment as it is kept leaves no commitment behind", async () => {
    const t = await sentTo(USUAL);
    const [row] = await db().forWorkspace(t.workspaceId).select(accountCommitmentSuggestions);
    const path = `${t.path}/suggestions/${row?.id ?? ""}`;
    const answers = await Promise.all([
      api("POST", `${path}/dismiss`, t.owner),
      api("POST", `${path}/confirm`, t.owner, {}),
    ]);
    expect(answers.map((each) => each.status).sort()).toEqual([200, 409]);
    const [after] = await db().forWorkspace(t.workspaceId).select(accountCommitmentSuggestions);
    const kept = (await db().forWorkspace(t.workspaceId).select(accountCommitments)).filter(
      (each) => each.id === after?.commitmentId || each.text.includes("usual discount"),
    );
    expect(kept).toHaveLength(after?.status === "dismissed" ? 0 : 1);
  });
});
