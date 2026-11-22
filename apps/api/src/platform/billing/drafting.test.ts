// T-064: reply drafting in hosted mode (AC-F050-1; CR-051), from a triaged
// reply to its draft with the fake model server behind a fake Workers AI
// binding and the fake BuildBase's credits: drafting and rewriting hold
// credits first and settle at the tokens used; without credits no model is
// asked, a draft lands as Needs your input (the spend cap reason) and a
// rewrite is refused with 402 `billing.insufficient_credits`.
import { AppError } from "@ce/core/errors";
import { newId, type Id } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import {
  companyFacts,
  defineSource,
  draftAnswer,
  draftingCalls,
  draftNow,
  draftRows,
  draftWith,
  modelsContext,
  offerFacts,
  triagedReply,
  useDrafting,
} from "../../features/drafting/fixtures/drafting.ts";
import { rewriteDraft } from "../../features/drafting/index.ts";
import { consumer } from "../../features/inbound/fixtures/inbound.ts";
import { createModelRunner } from "../../features/models/index.ts";
import { useHostedBilling } from "./fixtures/hosted.ts";

useDrafting();
const hosted = useHostedBilling();

async function repliedThread() {
  defineSource("offer", offerFacts());
  defineSource("company", companyFacts());
  defineSource("scheduling", { bookingLink: "https://cal.example/sam" });
  return await triagedReply();
}

function rewriteFor(workspaceId: Id<"ws">) {
  return {
    runtime: consumer(),
    runner: createModelRunner(modelsContext()),
    blobs: env.BLOBS,
    logger: createLogger({ correlationId: newId("cor"), sink: () => undefined }),
    workspaceId,
    actor: "c".repeat(24),
    correlationId: newId("cor"),
  };
}

describe("drafting in hosted mode", () => {
  it("AC-F050-1 a reply draft holds credits first and settles at the Workers AI tokens it used", async () => {
    const t = hosted();
    t.credits(200);
    const { workspaceId } = await repliedThread();
    draftWith(draftAnswer());
    await draftNow(workspaceId);
    const [draft] = await draftRows(workspaceId);
    expect(draft).toMatchObject({ status: "needs_approval" });
    const [hold] = t.holds();
    expect(hold).toMatchObject({ amount: 5, status: "settled" });
    expect(hold?.key).toMatch(/^draft:evt_/);
    expect(hold?.settled).toBeGreaterThan(0);
    expect(t.fake.state.credits.get(t.buildBaseId)?.available).toBe(200 - (hold?.settled ?? 0));
  });

  it("AC-F050-1 without credits no model is asked and the draft waits as Needs your input", async () => {
    const t = hosted();
    t.credits(0);
    const { workspaceId } = await repliedThread();
    draftWith(draftAnswer());
    await draftNow(workspaceId);
    const [draft] = await draftRows(workspaceId);
    expect(draft).toMatchObject({ status: "needs_input", statusReason: "spend_cap" });
    expect(draftingCalls()).toEqual([]);
    expect(t.holds()).toEqual([]);
  });

  it("AC-F050-1 a rewrite is charged, and refused with a clear message when credits run out", async () => {
    const t = hosted();
    t.credits(200);
    const { workspaceId } = await repliedThread();
    draftWith(draftAnswer());
    await draftNow(workspaceId);
    const [draft] = await draftRows(workspaceId);
    const draftId = (draft?.id ?? "") as Id<"drf">;
    draftWith(draftAnswer());
    await rewriteDraft(rewriteFor(workspaceId), { draftId, instruction: "Shorter, please." });
    expect(t.holds().map((hold) => [hold.key?.split(":")[0], hold.status])).toEqual([
      ["draft", "settled"],
      ["rewrite", "settled"],
    ]);

    t.credits(1);
    const calls = draftingCalls().length;
    const refused = await rewriteDraft(rewriteFor(workspaceId), {
      draftId,
      instruction: "Shorter again.",
    }).catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(AppError);
    expect(refused).toMatchObject({ code: "billing.insufficient_credits", status: 402 });
    expect(draftingCalls()).toHaveLength(calls);
    const [after] = await draftRows(workspaceId);
    expect(after?.version).toBe(2);
  });
});
