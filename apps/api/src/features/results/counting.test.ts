// T-054: what results count beside reply rates (F-043): the share of drafts
// sent without edits per model, for reply drafts and researched first
// emails (step 1 and CR-076's `angle.approved`); each sending domain's
// daily volume, warned at DOMAIN_WARN_DAILY_VOLUME (step 3, CR-046); and
// enrolment facts worked out again when the approval is handled after the
// first send (step 4, CR-059).
import { DOMAIN_WARN_DAILY_VOLUME } from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import { resultCounts, resultEnrollments } from "@ce/db";
import { describe, expect, it } from "vitest";
import { replySent } from "./fixtures/drafts.ts";
import { ALL_CAMPAIGNS, dayOf } from "./keys.ts";
import {
  angleWrittenBy,
  anotherContact,
  approve,
  clock,
  db,
  enrolledInCampaign,
  handleOutbox,
  handlerLogs,
  launchedCampaign,
  send,
  SLOTS,
  stepSent,
  useRecordedWorkflows,
  useResultsClock,
  useReview,
} from "./fixtures/results.ts";

useReview();
useRecordedWorkflows();
useResultsClock();

interface ModelGroup {
  key: string;
  kind: string;
  model: string;
  label: string;
  drafts: number;
  unedited: number;
}

async function resultsOf(setUp: { as: Parameters<typeof send>[2] }) {
  const response = await send("GET", "/v1/results", setUp.as);
  expect(response.status).toBe(200);
  return await response.json<{
    byModel: ModelGroup[];
    busyDomains: { domain: string; sent: number; limit: number }[];
    byAngle: { key: string; sent: number }[];
  }>();
}

const MODEL = { provider: "workers-ai", model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast" };

describe("results counting", () => {
  it("AC-F043-1 the share of drafts sent unedited is counted per model, for replies and first emails", async () => {
    const setUp = await launchedCampaign();
    await angleWrittenBy(setUp.workspaceId, setUp.contactId, MODEL);
    await approve(setUp, setUp.contactId);
    const edited = await anotherContact(setUp, MODEL);
    await approve(setUp, edited, { ...SLOTS, opener: "A person's own opener." });
    const threadId = newId("thr");
    await replySent(setUp.workspaceId, {
      threadId,
      mailboxId: setUp.mailboxId,
      edited: false,
      model: "@cf/meta/llama-3.1-8b-instruct",
    });
    await replySent(setUp.workspaceId, {
      threadId,
      mailboxId: setUp.mailboxId,
      edited: true,
      model: "@cf/meta/llama-3.1-8b-instruct",
    });
    expect((await resultsOf(setUp)).byModel).toEqual([
      {
        key: `first_email:${MODEL.provider}/${MODEL.model}`,
        kind: "first_email",
        model: `${MODEL.provider}/${MODEL.model}`,
        label: "Workers AI, large",
        drafts: 2,
        unedited: 1,
      },
      {
        key: "reply:workers-ai/@cf/meta/llama-3.1-8b-instruct",
        kind: "reply",
        model: "workers-ai/@cf/meta/llama-3.1-8b-instruct",
        label: "Workers AI, @cf/meta/llama-3.1-8b-instruct",
        drafts: 2,
        unedited: 1,
      },
    ]);
  });

  it("T-054 a sending domain reaching DOMAIN_WARN_DAILY_VOLUME today is warned about", async () => {
    const setUp = await enrolledInCampaign();
    const domain = "trybrightside.example";
    const data = db();
    await data.batch([
      data.forWorkspace(setUp.workspaceId).insert(resultCounts, {
        campaign: ALL_CAMPAIGNS,
        day: dayOf(clock.now()),
        dimension: "domain",
        key: domain,
        label: null,
        sent: DOMAIN_WARN_DAILY_VOLUME - 1,
        replied: 0,
        positive: 0,
        unsubscribed: 0,
        drafts: 0,
        unedited: 0,
      }),
    ]);
    expect((await resultsOf(setUp)).busyDomains).toEqual([]);
    await stepSent(setUp.workspaceId, { ...setUp, position: 1, threadId: newId("thr") });
    expect((await resultsOf(setUp)).busyDomains).toEqual([
      { domain, sent: DOMAIN_WARN_DAILY_VOLUME, limit: DOMAIN_WARN_DAILY_VOLUME },
    ]);
    expect(
      handlerLogs.some((line) => line.includes("sending domain reached its daily volume")),
    ).toBe(true);
  });

  it("CL-EVENT-03 a send handled before the enrolment's events still counts toward its angle", async () => {
    const setUp = await launchedCampaign();
    const response = await send("POST", `/v1/review/${setUp.contactId}/approve`, setUp.as, {
      runId: setUp.runId,
      campaignId: setUp.campaign.id,
    });
    const { enrollmentId } = await response.json<{ enrollmentId: string }>();
    await stepSent(setUp.workspaceId, {
      enrollmentId,
      position: 1,
      mailboxId: setUp.mailboxId,
      threadId: newId("thr"),
    });
    await handleOutbox(setUp.workspaceId, ["enrollment.started", "angle.approved"]);
    const rows = await db().forWorkspace(setUp.workspaceId).select(resultEnrollments);
    expect(rows).toMatchObject([
      { enrollmentId, campaignId: setUp.campaign.id, personaId: setUp.persona.id },
    ]);
    expect((await resultsOf(setUp)).byAngle).toMatchObject([{ sent: 1 }]);
  });
});
