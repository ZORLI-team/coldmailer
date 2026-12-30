// T-053: the sequence engine under a campaign (F-042). A draft or paused
// campaign holds its enrolments where they are and launching or resuming
// lets them go on (AC-F042-4); the first email takes the campaign's A/B
// subject and every email ends with its footer (AC-F042-1); a do-not-contact
// domain (AC-F042-3) or an address that may no longer be enrolled (CR-074)
// stops the enrolment. Local D1 and the fake SMTP and IMAP servers.
import { SEQUENCE_WAIT_MAX_DAYS } from "@ce/core/constants";
import { newId, type Id } from "@ce/core/ids";
import { MS_PER_DAY } from "@ce/core/time";
import { campaigns, dncDomains, eq, type CampaignFooter } from "@ce/db";
import { describe, expect, it } from "vitest";
// The registry first, as the Worker loads it.
import { handlers } from "../../events/handlers/index.ts";
import { enrollmentWaker } from "../campaigns/handlers.ts";
import { subjectVariantOf } from "./campaign.ts";
import { checkEnrollment } from "./engine.ts";
import {
  check,
  clock,
  db,
  engineContext,
  enrolled,
  enrollmentEvents,
  enrollmentNow,
  eventOf,
  handle,
  handlerDeps,
  moveToMonday,
  paramsOf,
  prospectAt,
  provisionedWorkspace,
  sequenceIn,
  servers,
  smtpMailbox,
  useSend,
} from "./fixtures/sequences.ts";

useSend();

const FOOTER: CampaignFooter = {
  postalAddress: "Brightside Ltd, 1 Example Street, London",
  optOutLine: "If this isn't relevant, reply 'stop' and I won't write again.",
};
const WAIT_LONG = { done: false, waitMs: SEQUENCE_WAIT_MAX_DAYS * MS_PER_DAY };

async function campaignSetUp(
  fields: {
    status?: "draft" | "active" | "paused";
    subjects?: string[];
    footer?: CampaignFooter | null;
    endsOn?: string;
  } = {},
) {
  const { workspaceId } = await provisionedWorkspace();
  const mailbox = await smtpMailbox(workspaceId);
  const sequenceId = await sequenceIn(workspaceId);
  const campaignId = newId("cmp");
  const data = db();
  await data.batch([
    data.forWorkspace(workspaceId).insert(campaigns, {
      id: campaignId,
      name: "Agency finance leads",
      offerId: null,
      personaId: newId("prs"),
      personaVersion: 1,
      sequenceId,
      subjects: fields.subjects ?? [],
      footer: fields.footer === undefined ? FOOTER : fields.footer,
      status: fields.status ?? "active",
      createdBy: "usr_owner",
      updatedBy: "usr_owner",
      launchedAt: null,
      launchedBy: null,
      pausedAt: null,
      endsOn: fields.endsOn ?? null,
    }),
  ]);
  const setStatus = async (status: "active" | "paused") => {
    await data.batch([
      data.forWorkspace(workspaceId).update(campaigns, { status }, eq(campaigns.id, campaignId)),
    ]);
  };
  return { workspaceId, mailbox, sequenceId, campaignId, setStatus };
}

/** The plain-text body of a raw message (base64 after the headers). */
function bodyOf(message: string): string {
  const encoded = message.slice(message.indexOf("\r\n\r\n") + 4).replace(/\s/g, "");
  return new TextDecoder().decode(Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0)));
}

const raw = (address: string) => servers.submissions(address).map((each) => each.raw);

describe("enrolments of a campaign", () => {
  it("AC-F042-4 pausing holds every enrolment where it is; resuming goes on from there", async () => {
    const setUp = await campaignSetUp();
    moveToMonday(10);
    const row = await enrolled(setUp.mailbox, setUp.sequenceId);
    expect(await check(row)).toEqual({ done: false, waitMs: 0 });
    expect(raw(setUp.mailbox.address)).toHaveLength(1);

    await setUp.setStatus("paused");
    clock.advance(3 * MS_PER_DAY);
    expect(await check(row, 2)).toEqual(WAIT_LONG);
    expect(raw(setUp.mailbox.address)).toHaveLength(1);
    expect(await enrollmentNow(row)).toMatchObject({ status: "active", stepsSent: 1 });

    await setUp.setStatus("active");
    const deps = handlerDeps();
    const resumed = eventOf("campaign.resumed", setUp.workspaceId, {
      campaignId: setUp.campaignId,
      sequenceId: setUp.sequenceId,
    });
    await handle(enrollmentWaker(deps), resumed);
    expect(handlers.list()).toContainEqual({
      type: "campaign.resumed",
      handler: "campaigns.enrollments_woken",
    });
    expect(deps.runs$.woken).toEqual([row.id]);
    expect(await check(row, 3)).toMatchObject({ done: true, status: "completed" });
    expect(raw(setUp.mailbox.address)).toHaveLength(2);
    expect(await enrollmentNow(row)).toMatchObject({ status: "completed", stepsSent: 2 });
  });

  it("CR-139 archiving stops the campaign's enrolments at their next wake: nothing more is sent", async () => {
    const setUp = await campaignSetUp();
    moveToMonday(10);
    const row = await enrolled(setUp.mailbox, setUp.sequenceId);
    await check(row);
    expect(raw(setUp.mailbox.address)).toHaveLength(1);
    const data = db();
    await data.batch([
      data
        .forWorkspace(setUp.workspaceId)
        .update(
          campaigns,
          { status: "archived", archivedAt: clock.now(), archivedBy: "usr_owner" },
          eq(campaigns.id, setUp.campaignId),
        ),
    ]);
    clock.advance(3 * MS_PER_DAY);
    expect(await check(row, 2)).toMatchObject({ done: true, status: "stopped" });
    expect(raw(setUp.mailbox.address)).toHaveLength(1);
    expect(await enrollmentNow(row)).toMatchObject({ stopReason: "stopped_by_person" });
  });

  it("CR-260 emails leave through its last day, and then everyone still in it stops", async () => {
    const lastDay = new Date(moveToMonday(10)).toISOString().slice(0, 10);
    const setUp = await campaignSetUp({ endsOn: lastDay });
    const row = await enrolled(setUp.mailbox, setUp.sequenceId);
    expect(await check(row)).toEqual({ done: false, waitMs: 0 });
    // The follow-up is days away, but nobody waits past the end to hear that they stopped.
    const waits = await check(row, 2);
    expect(waits.done).toBe(false);
    if (waits.done) return;
    expect(clock.now() + waits.waitMs).toBeLessThanOrEqual(Date.parse(lastDay) + 1.5 * MS_PER_DAY);
    clock.advance(waits.waitMs);
    expect(await check(row, 3)).toMatchObject({ done: true, status: "stopped" });
    expect(raw(setUp.mailbox.address)).toHaveLength(1);
    expect(await enrollmentNow(row)).toMatchObject({ stopReason: "campaign_ended" });
    const events = await enrollmentEvents(setUp.workspaceId);
    expect(events.at(-1)).toMatchObject({ version: 5, payload: { reason: "campaign_ended" } });
  });

  it("AC-F042-4 a draft campaign's enrolments wait for its launch", async () => {
    const setUp = await campaignSetUp({ status: "draft" });
    moveToMonday(10);
    const row = await enrolled(setUp.mailbox, setUp.sequenceId);
    expect(await check(row)).toEqual(WAIT_LONG);
    expect(raw(setUp.mailbox.address)).toHaveLength(0);
  });

  it("AC-F042-1 the first email takes the campaign's A/B subject and every email ends with its footer", async () => {
    const subjects = ["{{company}} reminders", "A question for {{first_name}}"];
    const setUp = await campaignSetUp({ subjects });
    moveToMonday(10);
    const first = await enrolled(setUp.mailbox, setUp.sequenceId);
    const second = await enrolled(setUp.mailbox, setUp.sequenceId, prospectAt());
    await check(first);
    await check(second);
    const sent = raw(setUp.mailbox.address);
    const expected = [first, second].map((row) =>
      (subjects[subjectVariantOf(row.id, 2)] ?? "")
        .replace("{{company}}", "Northwind")
        .replace("{{first_name}}", "Priya"),
    );
    sent.forEach((message, at) => {
      expect(message).toContain(`Subject: ${expected[at] ?? ""}`);
      expect(bodyOf(message)).toMatch(
        /\n\nIf this isn't relevant, reply 'stop' and I won't write again\.\nBrightside Ltd, 1 Example Street, London\s*$/,
      );
    });
    // The pick is fixed by the id, and the lines are spread over both.
    expect(subjectVariantOf("enr_01JC0000000000000000000000", 2)).toBe(
      subjectVariantOf("enr_01JC0000000000000000000000", 2),
    );
    const picks = new Set(Array.from({ length: 20 }, () => subjectVariantOf(newId("enr"), 2)));
    expect(picks).toEqual(new Set([0, 1]));
  });

  it("AC-F042-3 an enrolment at a domain put on the do-not-contact list stops before its next step", async () => {
    const setUp = await campaignSetUp();
    moveToMonday(10);
    const domain = `kiln-${crypto.randomUUID().slice(0, 8)}.example`;
    const row = await enrolled(setUp.mailbox, setUp.sequenceId, prospectAt(domain));
    const data = db();
    await data.batch([
      data
        .forWorkspace(setUp.workspaceId)
        .insert(dncDomains, { domain, source: "csv", addedBy: "usr_owner" }),
    ]);
    expect(await check(row)).toMatchObject({ done: true, status: "stopped" });
    expect(raw(setUp.mailbox.address)).toHaveLength(0);
    const events = await enrollmentEvents(setUp.workspaceId);
    expect(events.at(-1)).toMatchObject({
      type: "enrollment.stopped",
      version: 2,
      payload: { reason: "do_not_contact" },
    });
  });

  it("AC-F039-3 CR-074 a found contact's address is checked again before each step", async () => {
    const setUp = await campaignSetUp();
    moveToMonday(10);
    const row = await enrolled(setUp.mailbox, setUp.sequenceId, prospectAt(), {
      contactId: newId("ct"),
    });
    const asked: string[] = [];
    const context = {
      ...engineContext(),
      addressGate: (_workspaceId: Id<"ws">, address: string) => {
        asked.push(address);
        return Promise.resolve({ allowed: false as const, reason: "invalid" });
      },
    };
    expect(await checkEnrollment(context, paramsOf(row), 1)).toMatchObject({ done: true });
    expect(asked).toEqual([row.address]);
    expect(await enrollmentNow(row)).toMatchObject({
      status: "stopped",
      stopReason: "address_not_enrollable",
    });
    expect(raw(setUp.mailbox.address)).toHaveLength(0);
  });
});
