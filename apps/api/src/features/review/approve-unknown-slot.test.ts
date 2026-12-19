// CR-139: an angle flagged because the AI wrote a slot its template lacks
// (`slot_unknown`) can be approved. The app sends back the AI's text as it
// is; that slot is dropped, which counts as the edit a flagged angle needs.
// Changing the text of a slot the template lacks is still refused.
import { describe, expect, it } from "vitest";
import {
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

describe("approving an angle with a slot its template lacks", () => {
  it("CR-139 drops the slot, counts it as an edit and refuses a change to it", async () => {
    const setUp = await waitingAngle({ status: "flagged", extraSlots: { closing: "Cheers" } });
    const body = {
      runId: setUp.runId,
      sequenceId: await sequenceFor(setUp.as),
      mailboxId: await mailboxFor(setUp.as),
    };
    const path = `/v1/review/${setUp.contactId}/approve`;
    const changed = await send("POST", path, setUp.as, { ...body, slots: { closing: "Thanks" } });
    expect(changed.status).toBe(422);
    expect(await changed.json()).toMatchObject({ error: { code: "review.slot_unknown" } });
    const approved = await send("POST", path, setUp.as, {
      ...body,
      slots: { ...SLOTS, closing: "Cheers" },
    });
    expect(approved.status, await approved.clone().text()).toBe(200);
    expect(await approved.json()).toMatchObject({ edited: true });
  });
});
