// T-088: a draft written on a person's request in a thread that has none
// goes through the same pipeline as triage's (the context, the code checks
// and the single regeneration, AC-F029-2, AC-F029-3), records the
// instruction and who asked, and commits the caller's rows with it.
import type { Id } from "@ce/core/ids";
import { newId } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import { auditLog, desc, eq, messages, triageResults } from "@ce/db";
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
import { draftOnRequest } from "./request.ts";
import type { RewriteContext } from "./rewrite.ts";

useDrafting();

const MEMBER = "d".repeat(24);

function requestContext(workspaceId: Id<"ws">): RewriteContext {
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

describe("drafting on request", () => {
  it("AC-F029-2 T-088 writes a draft where triage wrote none, following the instruction, with the same checks", async () => {
    defineSource("offer", offerFacts());
    defineSource("company", companyFacts());
    defineSource("scheduling", { bookingLink: "https://cal.example/sam" });
    // An out-of-office reply gets no draft from triage.
    const { workspaceId } = await triagedReply(undefined, { intent: "out_of_office" });
    await draftNow(workspaceId);
    expect(await draftRows(workspaceId)).toEqual([]);

    const repository = db().forWorkspace(workspaceId);
    const [label] = await repository.select(triageResults, {
      orderBy: [desc(triageResults.createdAt)],
      limit: 1,
    });
    const [message] = await repository.select(messages, {
      where: eq(messages.id, label?.messageId ?? ""),
    });
    if (label === undefined || message === undefined) throw new Error("no triaged reply");
    const fine = draftAnswer({
      body: "Hi Priya, enjoy the time off. Pick a time when you are back: https://cal.example/sam",
    });
    draftWith(draftAnswer({ body: `${fine.body} Prices start at $49.` }), fine);
    const context = requestContext(workspaceId);
    const landed = await draftOnRequest(context, {
      basis: {
        threadId: label.threadId as Id<"thr">,
        mailboxId: label.mailboxId as Id<"mbx">,
        messageId: message.id as Id<"msg">,
        basisAt: message.sentAt ?? message.createdAt,
        contactId: null,
        companyId: null,
        intent: "out_of_office",
        mode: "short",
      },
      instruction: "Ask for a call after they are back.",
      alongside: (draft) => [
        context.runtime.db.forWorkspace(workspaceId).insert(auditLog, {
          actor: MEMBER,
          action: "draft.requested",
          subject: `draft:${draft.draftId}`,
          before: {},
          after: { status: draft.status },
          correlationId: newId("cor"),
        }),
      ],
    });
    expect(landed).toMatchObject({ version: 2, status: "needs_approval", reason: null });

    const [first, second] = draftingCalls();
    expect(first?.prompt).toContain(
      "The person who approves it asks: Ask for a call after they are back.",
    );
    expect(second?.prompt).toContain("price_not_published");
    const versions = await versionRows(workspaceId, landed.draftId);
    expect(
      versions.map((each) => [each.version, each.status, each.instruction, each.requestedBy]),
    ).toEqual([
      [1, "failed", "Ask for a call after they are back.", MEMBER],
      [2, "passed", "Ask for a call after they are back.", MEMBER],
    ]);
    const created = await eventsOfType(workspaceId, ["draft.created"]);
    expect(created.at(-1)).toMatchObject({
      actor: MEMBER,
      payload: { draftId: landed.draftId, version: 2, cause: "rewrite", status: "needs_approval" },
    });
    const audit = await repository.select(auditLog, {
      where: eq(auditLog.subject, `draft:${landed.draftId}`),
    });
    expect(audit).toHaveLength(1);
  });
});
