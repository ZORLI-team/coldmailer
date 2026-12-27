// CR-241: turning automatic approval off takes back what has not been sent,
// and it turns itself off with the person who turned it on.
import { createEvent, getEvent } from "@ce/core/events";
import { newId } from "@ce/core/ids";
import { and, angleReviews, enrollments, eq } from "@ce/db";
import { describe, expect, it } from "vitest";
import { handle } from "../../sequences/fixtures/records.ts";
import { handlerDeps } from "../../sequences/fixtures/sequences.ts";
import { run, trusted, useNoChecklist, view, type View } from "../fixtures/auto.ts";
import { addEmail, enrolledIn, sentFor } from "../fixtures/groups.ts";
import { clock, db, send, useRecordedWorkflows, useReview } from "../fixtures/review.ts";
import { autoApprovalEnder } from "./handlers.ts";

useReview();
useRecordedWorkflows();
useNoChecklist();

describe("turning it off", () => {
  it("CR-241 takes back what has not been sent, and nothing that has", async () => {
    const each = await trusted();
    const gone = await addEmail(each);
    clock.advance(1);
    const waiting = await addEmail(each);
    expect((await run()).approved).toBe(2);
    const [enrollment] = await enrolledIn(each.workspaceId, [gone]);
    await sentFor(each, enrollment?.id ?? "");
    const { version } = await view(each);
    const answered = await send("POST", "/v1/auto-approval/take-back", each.as, { version });
    expect(answered.status).toBe(200);
    expect(await answered.json<View>()).toMatchObject({ enabled: false, takingBack: false });
    const workspace = db().forWorkspace(each.workspaceId);
    expect(
      await workspace.select(enrollments, {
        where: and(eq(enrollments.contactId, waiting), eq(enrollments.status, "stopped")),
      }),
    ).toHaveLength(1);
    const left = await workspace.select(angleReviews, { where: eq(angleReviews.automatic, true) });
    expect(left.map(({ contactId }) => contactId)).toEqual([gone]);
    // Back in Review, and it stays there.
    expect((await run()).approved).toBe(0);
  });

  it("CR-241 takes many back over several runs", async () => {
    const each = await trusted();
    for (let at = 0; at < 12; at += 1) await addEmail(each);
    await run();
    await run();
    const { version, unsent } = await view(each);
    expect(unsent).toBe(12);
    const answered = await send("POST", "/v1/auto-approval/take-back", each.as, { version });
    expect(await answered.json<View>()).toMatchObject({ takingBack: true, unsent: 2 });
    await run();
    expect(await view(each)).toMatchObject({ takingBack: false, unsent: 0 });
  });

  it("CR-241 happens by itself when the person who turned it on leaves or changes role", async () => {
    const each = await trusted();
    await addEmail(each);
    const changed = (userId: string) => {
      const event = createEvent(
        getEvent("member.role_changed", 2),
        {
          workspaceId: each.workspaceId,
          subject: `member:${userId}`,
          actor: null,
          correlationId: newId("cor"),
          causationId: null,
          payload: { userId, change: "left", role: null, previousRole: "admin" },
        },
        { newId, now: () => clock.now() },
      );
      return handle(autoApprovalEnder(handlerDeps()), event);
    };
    await changed("0123456789abcdef01234567");
    expect((await view(each)).enabled).toBe(true);
    await changed(each.as.userId);
    expect(await view(each)).toMatchObject({ enabled: false, stopReason: "member_changed" });
    expect((await run()).approved).toBe(0);
  });
});
