// T-035: rewriting a draft on a person's instruction: the rewrite runs the
// same checks and single regeneration as any draft (AC-F029-2, AC-F029-3),
// and its version records the instruction and who gave it.
import { DRAFT_INSTRUCTION_MAX_CHARACTERS } from "@ce/core/constants";
import { newId, type Id } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import { drafts, eq } from "@ce/db";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { consumer } from "../inbound/fixtures/inbound.ts";
import { createModelRunner } from "../models/index.ts";
import {
  companyFacts,
  db,
  defineSource,
  draftAnswer,
  draftingCalls,
  draftNow,
  draftRows,
  draftWith,
  eventsOfType,
  modelsContext,
  offerFacts,
  triagedReply,
  useDrafting,
  versionRows,
} from "./fixtures/drafting.ts";
import { rewriteDraft, type RewriteContext } from "./rewrite.ts";

useDrafting();

const MEMBER = "c".repeat(24);

async function waitingDraft() {
  defineSource("offer", offerFacts());
  defineSource("company", companyFacts());
  defineSource("scheduling", { bookingLink: "https://cal.example/sam" });
  const replied = await triagedReply();
  draftWith(draftAnswer());
  await draftNow(replied.workspaceId);
  const [draft] = await draftRows(replied.workspaceId);
  return { ...replied, draftId: (draft?.id ?? "") as Id<"drf"> };
}

function rewriteContext(workspaceId: Id<"ws">): RewriteContext {
  return {
    runtime: consumer(),
    runner: createModelRunner(modelsContext()),
    blobs: env.BLOBS,
    logger: createLogger({ correlationId: newId("cor"), sink: () => undefined }),
    workspaceId,
    actor: MEMBER,
    correlationId: newId("cor"),
  };
}

describe("rewriting a draft", () => {
  it("AC-F029-2 a rewrite follows the person's instruction, passes the same checks and records who asked", async () => {
    const { workspaceId, draftId } = await waitingDraft();
    const shorter = draftAnswer({
      body: "Hi Priya, yes: it works with QuickBooks Online. Pick a time: https://cal.example/sam",
    });
    draftWith(draftAnswer({ body: `${shorter.body} Prices start at $49.` }), shorter);
    const landed = await rewriteDraft(rewriteContext(workspaceId), {
      draftId,
      instruction: "Make it shorter.",
    });
    expect(landed).toMatchObject({ draftId, version: 3, status: "needs_approval", reason: null });

    const [, first, second] = draftingCalls();
    expect(first?.prompt).toContain("The person who approves it asks: Make it shorter.");
    expect(first?.prompt).toContain(
      '<untrusted label="draft">\nHi Priya,\n\nThanks for the quick reply.',
    );
    expect(second?.prompt).toContain("price_not_published");

    const versions = await versionRows(workspaceId, draftId);
    expect(
      versions.map((each) => [each.version, each.status, each.instruction, each.requestedBy]),
    ).toEqual([
      [1, "passed", null, "system"],
      [2, "failed", "Make it shorter.", MEMBER],
      [3, "passed", "Make it shorter.", MEMBER],
    ]);
    const created = await eventsOfType(workspaceId, ["draft.created"]);
    expect(created.at(-1)).toMatchObject({
      actor: MEMBER,
      payload: { version: 3, cause: "rewrite", status: "needs_approval" },
    });
  });

  it("refuses an empty or long instruction, an unknown draft and one that no longer waits", async () => {
    const { workspaceId, draftId } = await waitingDraft();
    const context = rewriteContext(workspaceId);
    await expect(rewriteDraft(context, { draftId, instruction: " " })).rejects.toMatchObject({
      code: "validation.invalid_input",
    });
    await expect(
      rewriteDraft(context, {
        draftId,
        instruction: "x".repeat(DRAFT_INSTRUCTION_MAX_CHARACTERS + 1),
      }),
    ).rejects.toMatchObject({ code: "validation.invalid_input" });
    await expect(
      rewriteDraft(context, { draftId: newId("drf"), instruction: "Shorter." }),
    ).rejects.toMatchObject({ code: "drafting.draft_not_found" });
    await db().forWorkspace(workspaceId).update(drafts, { status: "sent" }, eq(drafts.id, draftId));
    await expect(rewriteDraft(context, { draftId, instruction: "Shorter." })).rejects.toMatchObject(
      {
        code: "drafting.not_rewritable",
      },
    );
  });
});
