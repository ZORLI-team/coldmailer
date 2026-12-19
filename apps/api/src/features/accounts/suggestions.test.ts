// CR-131: after a message we send is recorded, the workspace's model reads
// it for commitments the fixed rules missed, such as the usual discount.
// They are kept as suggestions that reply drafts never read until a person
// keeps one. Keep, with corrections, makes a normal commitment, Dismiss
// forgets it for good, and a private mailbox's suggestions stay with its
// readers. Against local D1 and R2, the fake mail servers and the fake
// model server, with fake values only.
import {
  accountCommitmentSuggestions,
  accountCommitments,
  and,
  companies,
  eq,
  modelUsage,
  resourceScopes,
} from "@ce/db";
import { describe, expect, it } from "vitest";
import { accountSource } from "./source.ts";
import {
  api,
  connectedSmtp,
  db,
  logs,
  provisionedWorkspace,
  suggestingCalls,
  suggestWith,
  useAccounts,
  writeTo,
} from "./fixtures/accounts.ts";
import { SUGGEST_PROMPT_VERSION } from "./prompts/suggest-v1.ts";

useAccounts();

const OWNER = "usr_owner";
const USUAL =
  "Hi Raj,\n\nThe Team plan is $49 per user per month. As agreed on the call, the usual discount applies to your first order. We'll throw in priority support.\n\nWorth a short call?";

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

async function sentTo(body: string) {
  const { workspaceId } = await provisionedWorkspace();
  const mailbox = await connectedSmtp(workspaceId);
  const domain = `acme-${crypto.randomUUID().slice(0, 8)}.example`;
  const raj = { name: "Raj Patel", address: `raj@${domain}` };
  await writeTo(mailbox, raj, body);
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
  it("CR-131 a promise the rules miss is suggested from the message we sent, quoted as untrusted, and drafts ignore it", async () => {
    suggestWith([
      { kind: "discount", text: "the usual discount applies to your first order", value: null },
    ]);
    const t = await sentTo(USUAL);
    const rows = await db().forWorkspace(t.workspaceId).select(accountCommitmentSuggestions);
    expect(rows).toMatchObject([
      {
        kind: "discount",
        text: "the usual discount applies to your first order",
        status: "suggested",
        origin: "model",
        promptVersion: SUGGEST_PROMPT_VERSION,
        mailboxId: t.mailbox.mailboxId,
      },
    ]);
    expect(rows[0]?.contactId).toMatch(/^ct_/);
    const [call] = suggestingCalls();
    expect(call?.prompt).toContain('<untrusted label="sent">');
    // What the rules read is listed as recorded, so the model leaves it out.
    expect(call?.prompt).toContain('<untrusted label="recorded">');
    expect(call?.prompt).toContain("$49 per user per month");
    const usage = await db().forWorkspace(t.workspaceId).select(modelUsage);
    expect(usage.some((row) => row.promptVersion === SUGGEST_PROMPT_VERSION)).toBe(true);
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
    suggestWith([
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
    const t = await sentTo(USUAL);
    const rows = await db().forWorkspace(t.workspaceId).select(accountCommitmentSuggestions);
    expect(rows.map((row) => row.text)).toEqual(["the usual discount applies to your first order"]);
  });

  it("CR-131 with no usable answer from the model nothing is suggested and the skip is logged", async () => {
    // Unscripted, the fake model answers prose, not the JSON schema: asked again once, then skipped.
    const t = await sentTo(USUAL);
    expect(await db().forWorkspace(t.workspaceId).select(accountCommitmentSuggestions)).toEqual([]);
    expect(suggestingCalls()).toHaveLength(2);
    expect(logs.join("\n")).toContain("accounts.suggestions_skipped");
    // The rules' own commitments are recorded as before.
    const recorded = await db().forWorkspace(t.workspaceId).select(accountCommitments);
    expect(recorded.map((row) => row.kind)).toContain("price");
  });

  it("CR-131 Keep makes a normal commitment with the corrections, and Dismiss forgets one for good", async () => {
    suggestWith([
      { kind: "discount", text: "the usual discount applies to your first order", value: null },
      { kind: "promise", text: "We'll throw in priority support", value: null },
    ]);
    const t = await sentTo(USUAL.replace("We'll throw in", "We'll add in"));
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
    suggestWith([
      { kind: "discount", text: "the usual discount applies to your first order", value: null },
    ]);
    const t = await sentTo(USUAL);
    const [row] = await db().forWorkspace(t.workspaceId).select(accountCommitmentSuggestions);
    const dismissed = await json<Suggestion>(
      await api("POST", `${t.path}/suggestions/${row?.id ?? ""}/dismiss`, t.owner),
      200,
    );
    expect(dismissed).toMatchObject({ status: "dismissed" });
    suggestWith([
      { kind: "discount", text: "the usual discount applies to your first order", value: null },
    ]);
    await writeTo(t.mailbox, { name: "Raj Patel", address: row?.toAddress ?? "" }, USUAL, "Again");
    const rows = await db().forWorkspace(t.workspaceId).select(accountCommitmentSuggestions);
    expect(rows.map((each) => each.status)).toEqual(["dismissed"]);
  });

  it("CR-131 a private mailbox's suggestions are its readers' only", async () => {
    suggestWith([
      { kind: "discount", text: "the usual discount applies to your first order", value: null },
    ]);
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

  it("CR-139 a teammate's private mailbox's suggestions are never shown to the model", async () => {
    suggestWith([
      { kind: "discount", text: "the usual discount applies to your first order", value: null },
    ]);
    const t = await sentTo(USUAL);
    await db()
      .forWorkspace(t.workspaceId)
      .update(accountCommitmentSuggestions, { mailboxId: "mbx_private" });
    const before = suggestingCalls().length;
    await writeTo(t.mailbox, t.raj, "Hi Raj,\n\nFollowing up on the plan. Worth a call?", "Plan");
    const later = suggestingCalls().slice(before);
    expect(later.length).toBeGreaterThan(0);
    for (const call of later)
      expect(JSON.stringify(call.body)).not.toContain("applies to your first order");
  });
});
