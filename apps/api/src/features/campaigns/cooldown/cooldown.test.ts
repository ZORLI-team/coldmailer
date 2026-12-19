// T-080: the cooldown after a sequence (CR-078). Through the campaigns'
// enrolment guard, a contact whose enrolment finished (completed or
// stopped) less than COOLDOWN_AFTER_SEQUENCE_DAYS ago cannot join another
// campaign; the refusal names the day they may. Local D1, the fake clock.
import { COOLDOWN_AFTER_SEQUENCE_DAYS } from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import { enrollments, eq } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  campaignOf,
  clock,
  db,
  launchedCampaign,
  send,
  sequenceFor,
  useRecordedWorkflows,
  useReview,
} from "../fixtures/campaigns.ts";
import { cooldownOf } from "./index.ts";

useReview();
useRecordedWorkflows();

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const COOLDOWN_MS = COOLDOWN_AFTER_SEQUENCE_DAYS * MS_PER_DAY;

/** A contact approved into a launched campaign whose enrolment a person then stopped. */
async function finishedContact() {
  const setUp = await launchedCampaign();
  const approved = await send("POST", `/v1/review/${setUp.contactId}/approve`, setUp.as, {
    runId: setUp.runId,
  });
  const { enrollmentId } = await approved.json<{ enrollmentId: Id<"enr"> }>();
  const stopped = await send("POST", `/v1/enrollments/${enrollmentId}/stop`, setUp.as);
  expect(stopped.status).toBe(200);
  const [row] = await db()
    .forWorkspace(setUp.workspaceId)
    .select(enrollments, { where: eq(enrollments.id, enrollmentId) });
  if (row?.endedAt == null) throw new Error("the enrolment did not end");
  // The first campaign lets go of the company, so only the cooldown is asked.
  expect((await send("POST", `/v1/campaigns/${setUp.campaign.id}/archive`, setUp.as)).status).toBe(
    200,
  );
  const other = await campaignOf(setUp.as, {
    name: "Agency founders",
    personaId: setUp.persona.id,
    sequenceId: await sequenceFor(setUp.as),
    mailboxIds: [setUp.mailboxId],
  });
  const enrolIntoOther = () =>
    send("POST", `/v1/sequences/${other.sequence.id}/enrollments`, setUp.as, {
      email: row.address,
      name: "Daniel Okafor",
      mailboxId: setUp.mailboxId,
      timeZone: "Europe/Berlin",
    });
  return {
    ...setUp,
    enrollmentId,
    address: row.address,
    endedAt: row.endedAt,
    other,
    enrolIntoOther,
  };
}

describe("the cooldown after a sequence", () => {
  it("T-080 a contact who finished a sequence cannot join another campaign until the cooldown ends, and the refusal names the day", async () => {
    const setUp = await finishedContact();
    const mayJoinAt = setUp.endedAt + COOLDOWN_MS;
    const day = new Date(mayJoinAt).toISOString().slice(0, 10);

    const refused = await setUp.enrolIntoOther();
    expect(refused.status).toBe(409);
    const answer = await refused.json<{ error: { message: string } }>();
    expect(answer).toMatchObject({
      error: {
        code: "campaign.contact_cooling_down",
        details: { mayJoinAt, enrollmentId: setUp.enrollmentId },
      },
    });
    expect(answer.error.message).toContain(day);
    expect(answer.error.message).toContain(`${String(COOLDOWN_AFTER_SEQUENCE_DAYS)} days`);

    clock.set(mayJoinAt - 1);
    expect((await setUp.enrolIntoOther()).status).toBe(409);
    clock.set(mayJoinAt);
    expect((await setUp.enrolIntoOther()).status).toBe(201);
  });

  it("T-080 only finished enrolments in another sequence count; one that never started does not", async () => {
    const setUp = await finishedContact();
    const data = db();
    const workspace = data.forWorkspace(setUp.workspaceId);
    const now = clock.now();
    expect(await cooldownOf(workspace, setUp.address, setUp.other.sequence.id, now)).toEqual({
      enrollmentId: setUp.enrollmentId,
      mayJoinAt: setUp.endedAt + COOLDOWN_MS,
    });
    // The same sequence is not "another campaign".
    expect(await cooldownOf(workspace, setUp.address, setUp.sequenceId, now)).toBeNull();
    expect(await cooldownOf(workspace, "someone@else.example", setUp.other.sequence.id, now)).toBe(
      null,
    );
    await data.batch([
      workspace.update(
        enrollments,
        { stopReason: "not_started" },
        eq(enrollments.id, setUp.enrollmentId),
      ),
    ]);
    expect(await cooldownOf(workspace, setUp.address, setUp.other.sequence.id, now)).toBeNull();
    expect((await setUp.enrolIntoOther()).status).toBe(201);
  });
});
