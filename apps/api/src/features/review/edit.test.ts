// CR-163: improving a first email before approval. The new text is checked
// as the model's is, shown in review with who changed it, and still waits
// for a person, who cannot approve an email edited since they read it. The
// model's own text is kept, so the approval records an edit, and a flagged
// angle put right this way can be approved.
import { angleReviews, angles, enrollments, eq } from "@ce/db";
import { describe, expect, it } from "vitest";
import { AGENT_WRITER, WRITTEN_BY_HEADER } from "../approval/written.ts";
import { call } from "../mailboxes/fixtures/mailboxes-api.ts";
import {
  db,
  mailboxFor,
  send,
  sequenceFor,
  SLOTS,
  useRecordedWorkflows,
  useReview,
  waitingAngle,
} from "./fixtures/review.ts";

useReview();
useRecordedWorkflows();

const ASK = "Could I send you a two-line example?";

interface Item {
  slots: Record<string, string>;
  email: { subject: string; body: string };
  claims: unknown[];
  edit: { by: string; byAgent: boolean; at: number } | null;
  review: unknown;
}
interface Refused {
  error: { code: string; details: Record<string, unknown> };
}
type SetUp = Awaited<ReturnType<typeof waitingAngle>>;

const edit = (setUp: SetUp, slots: Record<string, string>, as = setUp.as) =>
  send("PUT", `/v1/review/${setUp.contactId}/email`, as, { runId: setUp.runId, slots });

async function codeOf(response: Response) {
  return (await response.json<Refused>()).error.code;
}

async function approval(setUp: SetUp) {
  const body = {
    runId: setUp.runId,
    sequenceId: await sequenceFor(setUp.as),
    mailboxId: await mailboxFor(setUp.as),
  };
  return (more: Record<string, unknown> = {}) =>
    send("POST", `/v1/review/${setUp.contactId}/approve`, setUp.as, { ...body, ...more });
}

describe("improving a first email", () => {
  it("CR-163 keeps what is left out, shows the new email and who wrote it, and approves nothing", async () => {
    const setUp = await waitingAngle();
    const response = await call(`/v1/review/${setUp.contactId}/email`, setUp.as, {
      method: "PUT",
      headers: { "Content-Type": "application/json", [WRITTEN_BY_HEADER]: AGENT_WRITER },
      body: JSON.stringify({ runId: setUp.runId, slots: { ask: ASK } }),
    });
    expect(response.status).toBe(200);
    const item = await response.json<Item>();
    expect(item.slots).toEqual({ ...SLOTS, ask: ASK });
    expect(item.email).toEqual({
      subject: SLOTS.subject,
      body: `Hi Daniel,\n\n${SLOTS.opener}\n\n${SLOTS.bridge}\n\n${ASK}`,
    });
    expect(item.edit).toMatchObject({ by: setUp.as.userId, byAgent: true });
    expect(item.claims).toHaveLength(1);
    expect(item.review).toBeNull();
    const workspace = db().forWorkspace(setUp.workspaceId);
    expect(await workspace.select(enrollments)).toEqual([]);
    const [angle] = await workspace.select(angles);
    expect(angle?.slots).toEqual(SLOTS);

    const undone = await (await edit(setUp, { ask: SLOTS.ask })).json<Item>();
    expect(undone.edit).toBeNull();
  });

  it("CR-163 a claim no longer in the email is not shown as one", async () => {
    const setUp = await waitingAngle();
    const response = await edit(setUp, { opener: "I saw you are hiring a billing coordinator." });
    expect((await response.json<Item>()).claims).toEqual([]);
  });

  it("CR-163 refuses an invented figure, an empty or unknown slot, and an email over the limits", async () => {
    const setUp = await waitingAngle();
    for (const [slots, code] of [
      [{ ask: "We save teams 37 hours a month. Interested?" }, "review.figure_unsupported"],
      [{ ask: " " }, "template.slot_empty"],
      [{ closing: "Thanks" }, "review.slot_unknown"],
      [{ bridge: "to ".repeat(150) }, "template.lint_failed"],
    ] as const) {
      const response = await edit(setUp, slots);
      expect(response.status, code).toBe(422);
      expect(await codeOf(response)).toBe(code);
    }
    // "120+" is in the saved evidence, so it may be used.
    expect((await edit(setUp, { ask: "How do you bill 120 brands today?" })).status).toBe(200);
  });

  it("CR-163 no one approves an email edited since they read it; then the edit is what is sent", async () => {
    const setUp = await waitingAngle();
    const approve = await approval(setUp);
    const item = await (await edit(setUp, { ask: ASK })).json<Item>();
    const unseen = await approve();
    expect(unseen.status).toBe(409);
    expect(await codeOf(unseen)).toBe("review.email_changed");
    const approved = await approve({ editedAt: item.edit?.at });
    expect(approved.status).toBe(200);
    expect(await approved.json()).toMatchObject({ edited: true });
    const workspace = db().forWorkspace(setUp.workspaceId);
    const [enrolled] = await workspace.select(enrollments);
    expect(enrolled?.values.ai).toEqual({ ...SLOTS, ask: ASK });
    const [review] = await workspace.select(angleReviews, {
      where: eq(angleReviews.contactId, setUp.contactId),
    });
    expect(review?.slots).toEqual({ ...SLOTS, ask: ASK });
    expect(await codeOf(await edit(setUp, { ask: ASK }))).toBe("review.already_reviewed");
  });

  it("CR-163 a flagged email put right this way can be approved", async () => {
    const setUp = await waitingAngle({ status: "flagged" });
    const approve = await approval(setUp);
    expect((await approve()).status).toBe(422);
    const item = await (await edit(setUp, { ask: ASK })).json<Item>();
    expect((await approve({ editedAt: item.edit?.at })).status).toBe(200);
  });

  it("CL-SEC-01 needs drafts.approve", async () => {
    const setUp = await waitingAngle();
    const refused = await edit(setUp, { ask: ASK }, { ...setUp.as, deny: "drafts.approve" });
    expect(refused.status).toBe(403);
  });
});
