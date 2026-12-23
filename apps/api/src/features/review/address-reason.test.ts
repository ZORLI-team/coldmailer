// CR-171: Review says which check decided an address's status, so nobody
// takes an imported address for one whose mailbox was checked.
import { contactEmails, eq } from "@ce/db";
import { describe, expect, it } from "vitest";
import { db, send, useRecordedWorkflows, useReview, waitingAngle } from "./fixtures/review.ts";

useReview();
useRecordedWorkflows();

describe("an address in Review", () => {
  it("CR-171 the queue and the item say which check decided the address's status", async () => {
    const setUp = await waitingAngle();
    const data = db();
    await data.batch([
      data
        .forWorkspace(setUp.workspaceId)
        .update(
          contactEmails,
          { source: "import", reason: "imported" },
          eq(contactEmails.contactId, setUp.contactId),
        ),
    ]);
    const email = { status: "valid", source: "import", reason: "imported" };
    const queue = await send("GET", "/v1/review", setUp.as);
    expect(await queue.json()).toMatchObject({ items: [{ email }] });
    const item = await send("GET", `/v1/review/${setUp.contactId}`, setUp.as);
    expect(await item.json()).toMatchObject({ contact: { email } });
  });
});
