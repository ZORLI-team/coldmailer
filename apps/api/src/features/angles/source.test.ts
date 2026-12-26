// T-051 step 4 (CR-054): reply drafts read the angle layer from the
// contact's newest angle that passed every check; a flagged angle, another
// contact or a thread without a known contact leaves the layer empty. The
// handler registry defines the source, as it loads wherever drafts are
// written.
import { newId, type Id } from "@ce/core/ids";
import { angleReviews, angles } from "@ce/db";
import { describe, expect, it } from "vitest";
import "../../events/handlers/index.ts";
import { draftingSources, type SourceRequest } from "../drafting/index.ts";
import { clock, db, useResearch } from "./fixtures/angles.ts";
import { provisionedWorkspace } from "../fit/fixtures/fit.ts";
import { angleSource } from "./source.ts";
import { DEFAULT_FIRST_EMAIL } from "./template.ts";

useResearch();

async function angleRow(
  workspaceId: Id<"ws">,
  contactId: Id<"ct">,
  status: "ready" | "flagged",
  useCase: string,
  writtenAt: number,
): Promise<void> {
  const data = db();
  await data.batch([
    data.forWorkspace(workspaceId).insert(angles, {
      contactId,
      companyId: newId("co"),
      runId: newId("cor"),
      personaId: newId("prs"),
      personaVersion: 1,
      offerId: null,
      offerVersion: null,
      status,
      reason: status === "ready" ? null : "check_failed",
      useCase,
      pain: "Reminders are sent by hand.",
      template: DEFAULT_FIRST_EMAIL,
      slots: {},
      subject: null,
      body: null,
      claims: [],
      failedChecks: [],
      attempts: 1,
      model: null,
      provider: null,
      promptVersion: null,
      writtenAt,
    }),
  ]);
}

function requestFor(workspaceId: Id<"ws">, contactId: Id<"ct"> | null): SourceRequest {
  return {
    repository: db().forWorkspace(workspaceId),
    workspaceId,
    mailboxId: newId("mbx"),
    threadId: newId("thr"),
    contactId,
    companyId: null,
    prospectAddress: "daniel@northwindstudio.example",
    questions: [],
  };
}

describe("the angle layer of reply drafts", () => {
  it("CR-222 a reply stays on the email they were sent, not on a newer one", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const daniel = newId("ct");
    const now = clock.now();
    await angleRow(workspaceId, daniel, "flagged", "What they were sent.", now - 1000);
    const workspace = db().forWorkspace(workspaceId);
    const [sent] = await workspace.select(angles);
    if (sent === undefined) throw new Error("no angle");
    await angleRow(workspaceId, daniel, "ready", "What was written later.", now);
    await workspace.insert(angleReviews, {
      ...{ contactId: daniel, runId: sent.runId, companyId: sent.companyId },
      ...{ personaId: sent.personaId, personaVersion: 1, decision: "approved", edited: true },
      ...{ reviewedBy: "usr_1", reviewedAt: now },
    });
    expect(await angleSource(requestFor(workspaceId, daniel))).toMatchObject({
      useCase: "What they were sent.",
    });
  });

  it("AC-F040-1 a reply to a contact stays on the use case and pain of their newest ready angle", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const daniel = newId("ct");
    const now = clock.now();
    await angleRow(workspaceId, daniel, "ready", "Older use case.", now - 1000);
    await angleRow(
      workspaceId,
      daniel,
      "ready",
      "Take reminders off the billing hire's list.",
      now,
    );
    await angleRow(workspaceId, daniel, "flagged", "A flagged one is never used.", now + 1000);
    const layer = await draftingSources.load("angle", requestFor(workspaceId, daniel));
    expect(layer).toEqual({
      useCase: "Take reminders off the billing hire's list.",
      pain: "Reminders are sent by hand.",
    });
    expect(await angleSource(requestFor(workspaceId, newId("ct")))).toBeNull();
    expect(await angleSource(requestFor(workspaceId, null))).toBeNull();
    // Another workspace's angle is never read.
    const other = await provisionedWorkspace();
    expect(await angleSource(requestFor(other.workspaceId, daniel))).toBeNull();
  });
});
