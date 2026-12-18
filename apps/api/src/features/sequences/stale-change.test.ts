// CR-139: a change made from a row read before the enrolment ended changes
// nothing and emits no event, so a stop racing another stop (or a send)
// does not announce a second `enrollment.stopped`.
import { newId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import {
  enrolled,
  enrollmentEvents,
  logger,
  moveToMonday,
  prospectAt,
  provisionedWorkspace,
  runtime,
  sequenceIn,
  smtpMailbox,
  useSend,
} from "./fixtures/sequences.ts";
import { pauseEnrollment, stopEnrollment } from "./transitions.ts";

useSend();

describe("a change from a stale row", () => {
  it("CR-139 changes nothing and emits no event once the enrolment ended", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await smtpMailbox(workspaceId);
    const sequenceId = await sequenceIn(workspaceId);
    moveToMonday(9);
    const domain = `contoso-${crypto.randomUUID().slice(0, 6)}.example`;
    const row = await enrolled(mailbox, sequenceId, prospectAt(domain, "ana"));
    const context = {
      runtime: runtime(),
      logger,
      cause: { correlationId: newId("cor"), causationId: null, actor: null },
    };
    expect(await stopEnrollment(context, row, "stopped_by_person")).not.toBeNull();
    // `row` still says active: the second stop and a pause from it do nothing.
    expect(await stopEnrollment(context, row, "company_replied")).toBeNull();
    expect(await pauseEnrollment(context, row, "reply")).toBeNull();
    const events = (await enrollmentEvents(workspaceId)).filter(
      (event) => event.type === "enrollment.stopped" || event.type === "enrollment.paused",
    );
    expect(events.map((event) => event.payload)).toEqual([
      expect.objectContaining({ enrollmentId: row.id, reason: "stopped_by_person" }),
    ]);
  });
});
