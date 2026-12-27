// CR-245: a time zone a person gives while approving is kept on the contact
// when they say it is theirs, and only when none was known.
import { contacts, enrollments, eq } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  db,
  mailboxFor,
  send,
  sequenceFor,
  useRecordedWorkflows,
  useReview,
  waitingAngle,
} from "./fixtures/review.ts";

useReview();
useRecordedWorkflows();

async function approvedIn(known: string | null, body: Record<string, unknown>) {
  const setUp = await waitingAngle({ timeZone: known });
  const response = await send("POST", `/v1/review/${setUp.contactId}/approve`, setUp.as, {
    runId: setUp.runId,
    sequenceId: await sequenceFor(setUp.as),
    mailboxId: await mailboxFor(setUp.as),
    ...body,
  });
  expect(response.status).toBe(200);
  const workspace = db().forWorkspace(setUp.workspaceId);
  const [contact] = await workspace.select(contacts, { where: eq(contacts.id, setUp.contactId) });
  const [enrollment] = await workspace.select(enrollments);
  return { kept: contact?.timeZone, sent: enrollment?.timeZone };
}

describe("the time zone given while approving", () => {
  it("CR-245 is kept on the person only when they say it is theirs", async () => {
    const timeZone = "Europe/Berlin";
    expect(await approvedIn(null, { timeZone, keepTimeZone: true })).toEqual({
      kept: timeZone,
      sent: timeZone,
    });
    expect(await approvedIn(null, { timeZone })).toEqual({ kept: null, sent: timeZone });
  });

  it("CR-245 never replaces one that is known", async () => {
    const known = "America/New_York";
    expect(await approvedIn(known, { timeZone: "Europe/Berlin", keepTimeZone: true })).toEqual({
      kept: known,
      sent: "Europe/Berlin",
    });
  });
});
