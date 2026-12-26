// T-080: the cooldown after a sequence (CR-078). Through the campaigns'
// enrolment guard, a contact whose enrolment finished (completed or
// stopped) less than COOLDOWN_AFTER_SEQUENCE_DAYS ago cannot join another
// campaign; the refusal names the day they may. Local D1, the fake clock.
import { COOLDOWN_AFTER_SEQUENCE_DAYS } from "@ce/core/constants";
import { newId, type Id } from "@ce/core/ids";
import { MS_PER_DAY } from "@ce/core/time";
import { enrollments, eq, messages } from "@ce/db";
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

const COOLDOWN_MS = COOLDOWN_AFTER_SEQUENCE_DAYS * MS_PER_DAY;

/** A contact approved into a launched campaign whose enrolment a person then stopped. */
/** Someone whose enrolment a person stopped, after their first email unless `emailed` is false. */
async function finishedContact(emailed = true) {
  const setUp = await launchedCampaign();
  const approved = await send("POST", `/v1/review/${setUp.contactId}/approve`, setUp.as, {
    runId: setUp.runId,
  });
  const { enrollmentId } = await approved.json<{ enrollmentId: Id<"enr"> }>();
  const stopped = await send("POST", `/v1/enrollments/${enrollmentId}/stop`, setUp.as);
  expect(stopped.status).toBe(200);
  if (emailed) {
    const data = db();
    const workspace = data.forWorkspace(setUp.workspaceId);
    await data.batch([
      workspace.update(enrollments, { stepsSent: 1 }, eq(enrollments.id, enrollmentId)),
    ]);
  }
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

  it("CR-220 someone stopped before any email went out may join another campaign at once", async () => {
    const setUp = await finishedContact(false);
    const workspace = db().forWorkspace(setUp.workspaceId);
    expect(await cooldownOf(workspace, setUp.address, clock.now())).toBeNull();
    expect((await setUp.enrolIntoOther()).status).toBe(201);
  });

  it("T-080 only finished enrolments count; one that never started does not", async () => {
    const setUp = await finishedContact();
    const data = db();
    const workspace = data.forWorkspace(setUp.workspaceId);
    const now = clock.now();
    expect(await cooldownOf(workspace, setUp.address, now)).toEqual({
      enrollmentId: setUp.enrollmentId,
      mayJoinAt: setUp.endedAt + COOLDOWN_MS,
    });
    expect(await cooldownOf(workspace, "someone@else.example", now)).toBe(null);
    await data.batch([
      workspace.update(
        enrollments,
        { stopReason: "not_started" },
        eq(enrollments.id, setUp.enrollmentId),
      ),
    ]);
    expect(await cooldownOf(workspace, setUp.address, now)).toBeNull();
    expect((await setUp.enrolIntoOther()).status).toBe(201);
  });

  it("CR-167 a contact the campaign emailed cannot join the same campaign again until the cooldown ends", async () => {
    const setUp = await launchedCampaign();
    const enrol = () =>
      send("POST", `/v1/sequences/${setUp.sequenceId}/enrollments`, setUp.as, {
        email: "daniel.okafor@agency.example",
        name: "Daniel Okafor",
        mailboxId: setUp.mailboxId,
        timeZone: "Europe/Berlin",
      });
    const first = await enrol();
    expect(first.status).toBe(201);
    const { id } = await first.json<{ id: Id<"enr"> }>();
    const endedAt = clock.now();
    const data = db();
    const workspace = data.forWorkspace(setUp.workspaceId);
    await data.batch([
      workspace.update(
        enrollments,
        { status: "completed", stepsSent: 3, endedAt },
        eq(enrollments.id, id),
      ),
    ]);

    const refused = await enrol();
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({
      error: {
        code: "campaign.contact_cooling_down",
        details: { mayJoinAt: endedAt + COOLDOWN_MS, enrollmentId: id },
      },
    });
    clock.set(endedAt + COOLDOWN_MS);
    expect((await enrol()).status).toBe(201);
  });

  it.each([
    ["sending", true],
    ["sent", true],
    ["failed", false],
  ] as const)(
    "CR-167 a first email left %s by an enrolment that was stopped: held back is %s",
    async (status, held) => {
      const setUp = await finishedContact(false);
      const data = db();
      const workspace = data.forWorkspace(setUp.workspaceId);
      await data.batch([
        workspace.insert(messages, {
          id: newId("msg"),
          mailboxId: setUp.mailboxId,
          direction: "outbound",
          purpose: "cold",
          status,
          idempotencyKey: `${setUp.enrollmentId}:1`,
          attempts: 1,
          rfcMessageId: `<${setUp.enrollmentId}@trybrightside.example>`,
          references: [],
          subject: "Hello",
          fromAddress: "sam@trybrightside.example",
          addresses: { to: [setUp.address], cc: [] },
        }),
      ]);
      const cooldown = await cooldownOf(workspace, setUp.address, clock.now());
      expect(cooldown?.enrollmentId ?? null).toBe(held ? setUp.enrollmentId : null);
    },
  );
});
