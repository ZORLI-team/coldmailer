// CR-123 FLOW-3: "Pause all sending" is a workspace setting the engine reads
// before each step: while on, a due step is not sent and the enrolment is
// held (`sending_blocked`); turning it off wakes the held enrolments at once,
// and turning it on again wakes nobody. Local D1 with the fake mail servers.
import { describe, expect, it } from "vitest";
import {
  check,
  clock,
  enrolled,
  enrollmentNow,
  eventOf,
  handle,
  handlerDeps,
  moveToMonday,
  prospectAt,
  provisionedWorkspace,
  sequenceIn,
  servers,
  smtpMailbox,
  useSend,
} from "./fixtures/sequences.ts";
import { setSendingPaused } from "./fixtures/pause.ts";
import { sendingUnblocker } from "./unblock-handlers.ts";

useSend();

describe("pause all sending", () => {
  it("CR-123 FLOW-3 while paused no step leaves; resuming frees the held enrolments", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await smtpMailbox(workspaceId);
    const sequenceId = await sequenceIn(workspaceId);
    moveToMonday(9);
    const row = await enrolled(mailbox, sequenceId, prospectAt());
    const changed = (version: number) =>
      eventOf("setting.changed", workspaceId, {
        scope: "workspace",
        section: "sending_pause",
        version,
      });
    const deps = handlerDeps();

    const paused = await setSendingPaused(workspaceId, true);
    await check(row);
    expect(servers.submissions(mailbox.address)).toHaveLength(0);
    expect(await enrollmentNow(row)).toMatchObject({
      status: "paused",
      pauseReason: "sending_blocked",
    });
    await handle(sendingUnblocker(deps), changed(paused));
    expect(await enrollmentNow(row)).toMatchObject({ status: "paused" });
    expect(deps.runs$.woken).toEqual([]);

    clock.advance(1);
    await handle(sendingUnblocker(deps), changed(await setSendingPaused(workspaceId, false)));
    expect(await enrollmentNow(row)).toMatchObject({ status: "active" });
    expect(deps.runs$.woken).toEqual([row.id]);
    await check(row);
    expect(servers.submissions(mailbox.address)).toHaveLength(1);
  });

  it("CR-123 FLOW-3 another section changing frees nobody", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await smtpMailbox(workspaceId);
    const sequenceId = await sequenceIn(workspaceId);
    moveToMonday(9);
    const row = await enrolled(mailbox, sequenceId, prospectAt());
    await setSendingPaused(workspaceId, true);
    await check(row);
    await setSendingPaused(workspaceId, false);
    const deps = handlerDeps();
    await handle(
      sendingUnblocker(deps),
      eventOf("setting.changed", workspaceId, {
        scope: "workspace",
        section: "send_window",
        version: 2,
      }),
    );
    expect(await enrollmentNow(row)).toMatchObject({ status: "paused" });
  });
});
