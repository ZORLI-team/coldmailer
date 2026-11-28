// CR-131 in hosted mode: reading a sent message for commitments the rules
// missed holds BILLING_COMMITMENT_SUGGESTION_CREDITS first and settles at
// what it used; without credits no model is asked, nothing is suggested and
// the skip is logged. Against the fake BuildBase's credits and the fake
// model server; fake values only.
import { BILLING_COMMITMENT_SUGGESTION_CREDITS } from "@ce/core/constants";
import { accountCommitmentSuggestions } from "@ce/db";
import { describe, expect, it } from "vitest";
import { useHostedBilling } from "../../platform/billing/fixtures/hosted.ts";
import {
  connectedSmtp,
  db,
  logs,
  provisionedWorkspace,
  suggestingCalls,
  suggestWith,
  useAccounts,
  writeTo,
} from "./fixtures/accounts.ts";

useAccounts();
const hosted = useHostedBilling();

const BODY = "Hi Raj,\n\nAs agreed, the usual discount applies to your first order.";

async function sent() {
  const { workspaceId } = await provisionedWorkspace();
  const mailbox = await connectedSmtp(workspaceId);
  const raj = { name: "Raj Patel", address: `raj@acme-${crypto.randomUUID().slice(0, 8)}.example` };
  await writeTo(mailbox, raj, BODY);
  return workspaceId;
}

describe("suggested commitments in hosted mode", () => {
  it("CR-131 holds the suggestion credits first and settles them", async () => {
    const t = hosted();
    t.credits(200);
    suggestWith([
      { kind: "discount", text: "the usual discount applies to your first order", value: null },
    ]);
    const workspaceId = await sent();
    expect(await db().forWorkspace(workspaceId).select(accountCommitmentSuggestions)).toHaveLength(
      1,
    );
    const hold = t.holds().find((each) => each.key?.includes("suggest:") === true);
    expect(hold).toMatchObject({ amount: BILLING_COMMITMENT_SUGGESTION_CREDITS });
    expect(hold?.status).not.toBe("held");
  });

  it("CR-131 without credits no model is asked, nothing is suggested and the skip is logged", async () => {
    const t = hosted();
    t.credits(0);
    suggestWith([
      { kind: "discount", text: "the usual discount applies to your first order", value: null },
    ]);
    const workspaceId = await sent();
    expect(suggestingCalls()).toEqual([]);
    expect(await db().forWorkspace(workspaceId).select(accountCommitmentSuggestions)).toEqual([]);
    expect(logs.join("\n")).toMatch(/accounts\.suggestions_skipped.*no_credits/);
  });
});
