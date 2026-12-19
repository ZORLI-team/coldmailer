// T-080: archiving a campaign (CR-078). It stops the running and held
// enrolments (as stopped by the person who archived it), keeps its results,
// releases every company claim it holds in the archive's own batch (so
// another campaign may enrol there, AC-F042-2) and emits the archived
// event; an archived campaign is never launched, resumed, changed or enrolled into.
import { createEvent, getEvent } from "@ce/core/events";
import { newId, type Id } from "@ce/core/ids";
import { companyClaims, enrollments, eq } from "@ce/db";
import { describe, expect, it } from "vitest";
// The registry first, as the Worker loads it.
import { handlers } from "../../../events/handlers/index.ts";
import { handle, handlerDeps } from "../../sequences/fixtures/sequences.ts";
import {
  campaignOf,
  clock,
  contactWithAngle,
  db,
  eventsOf,
  FOOTER,
  launchedCampaign,
  send,
  sequenceFor,
  useRecordedWorkflows,
  useReview,
} from "../fixtures/campaigns.ts";
import { CAMPAIGN_HANDLERS, enrollmentsStopper } from "../handlers.ts";

useReview();
useRecordedWorkflows();

/** A launched campaign with one approved contact enrolled, holding the company. */
async function enrolledCampaign() {
  const setUp = await launchedCampaign();
  const approved = await send("POST", `/v1/review/${setUp.contactId}/approve`, setUp.as, {
    runId: setUp.runId,
  });
  if (approved.status !== 200) throw new Error(`not approved: ${String(approved.status)}`);
  const { enrollmentId } = await approved.json<{ enrollmentId: Id<"enr"> }>();
  return { ...setUp, enrollmentId };
}

const claimsOf = (workspaceId: Id<"ws">) => db().forWorkspace(workspaceId).select(companyClaims);

async function enrolmentRow(workspaceId: Id<"ws">, id: string) {
  const [row] = await db()
    .forWorkspace(workspaceId)
    .select(enrollments, { where: eq(enrollments.id, id) });
  return row;
}

describe("archiving a campaign", () => {
  it("T-080 AC-F042-2 archives in one batch with its event and releases every company claim it holds", async () => {
    const setUp = await enrolledCampaign();
    expect(await claimsOf(setUp.workspaceId)).toHaveLength(1);

    const archived = await send("POST", `/v1/campaigns/${setUp.campaign.id}/archive`, setUp.as);
    expect(archived.status).toBe(200);
    expect(await archived.json()).toMatchObject({
      id: setUp.campaign.id,
      status: "archived",
      archivedAt: clock.now(),
    });
    expect(await claimsOf(setUp.workspaceId)).toEqual([]);
    expect(await eventsOf(setUp.workspaceId, "campaign.archived")).toEqual([
      {
        subject: `campaign:${setUp.campaign.id}`,
        actor: setUp.as.userId,
        payload: { campaignId: setUp.campaign.id, sequenceId: setUp.sequenceId },
      },
    ]);
    // The directory no longer names a campaign holding the company.
    const directory = await send(
      "GET",
      `/v1/campaigns/directory?companyIds=${setUp.companyId}`,
      setUp.as,
    );
    expect(await directory.json()).toMatchObject({
      companies: [{ id: setUp.companyId, campaign: null }],
    });

    // Another campaign may now enrol at the company.
    const other = await campaignOf(setUp.as, {
      name: "Agency founders",
      personaId: setUp.persona.id,
      sequenceId: await sequenceFor(setUp.as),
      mailboxIds: [setUp.mailboxId],
      footer: FOOTER,
    });
    const colleague = await contactWithAngle(
      setUp.workspaceId,
      setUp.companyId,
      setUp.runId,
      setUp.persona.id,
    );
    const approved = await send("POST", `/v1/review/${colleague}/approve`, setUp.as, {
      runId: setUp.runId,
      campaignId: other.id,
    });
    expect(approved.status).toBe(200);
    expect(await claimsOf(setUp.workspaceId)).toMatchObject([
      { companyDomain: "northwind.example", campaignId: other.id },
    ]);
  });

  it("T-080 the archive handler stops the running and held enrolments, wakes them, and keeps their results", async () => {
    const setUp = await enrolledCampaign();
    expect((await send("POST", `/v1/campaigns/${setUp.campaign.id}/pause`, setUp.as)).status).toBe(
      200,
    );
    expect(
      (await send("POST", `/v1/campaigns/${setUp.campaign.id}/archive`, setUp.as)).status,
    ).toBe(200);
    expect(handlers.list()).toContainEqual({
      type: "campaign.archived",
      handler: CAMPAIGN_HANDLERS.enrollmentsStopped,
    });
    const event = createEvent(
      getEvent("campaign.archived", 1),
      {
        workspaceId: setUp.workspaceId,
        subject: `campaign:${setUp.campaign.id}`,
        actor: setUp.as.userId,
        correlationId: newId("cor"),
        causationId: null,
        payload: { campaignId: setUp.campaign.id, sequenceId: setUp.sequenceId },
      },
      { newId, now: () => clock.now() },
    );
    const deps = handlerDeps();
    const first = await handle(enrollmentsStopper(deps), event);
    const again = await handle(enrollmentsStopper(deps), event);
    expect([first.kind, again.kind]).toEqual(["processed", "skipped"]);
    expect(deps.runs$.woken).toEqual([setUp.enrollmentId]);
    expect(await enrolmentRow(setUp.workspaceId, setUp.enrollmentId)).toMatchObject({
      status: "stopped",
      stopReason: "stopped_by_person",
      endedAt: clock.now(),
    });
    expect(await eventsOf(setUp.workspaceId, "enrollment.stopped")).toMatchObject([
      {
        actor: setUp.as.userId,
        payload: { enrollmentId: setUp.enrollmentId, reason: "stopped_by_person" },
      },
    ]);
    // Its results stay: the campaign and its enrolments are still read.
    const listed = await send("GET", `/v1/campaigns/${setUp.campaign.id}/enrollments`, setUp.as);
    expect(await listed.json()).toMatchObject({
      items: [{ id: setUp.enrollmentId, status: "stopped" }],
    });
    const campaigns = await send("GET", "/v1/campaigns", setUp.as);
    expect(await campaigns.json()).toMatchObject({
      items: [{ id: setUp.campaign.id, status: "archived" }],
    });
  });

  it("T-080 an archived campaign cannot be launched, resumed, changed, archived again or enrolled into", async () => {
    const setUp = await launchedCampaign();
    const path = `/v1/campaigns/${setUp.campaign.id}`;
    expect((await send("POST", `${path}/archive`, setUp.as)).status).toBe(200);
    for (const action of ["launch", "resume", "pause", "archive"]) {
      const refused = await send("POST", `${path}/${action}`, setUp.as);
      expect(refused.status, action).toBe(409);
      expect(await refused.json()).toMatchObject({ error: { code: "campaign.wrong_state" } });
    }
    const changed = await send("PUT", path, setUp.as, { name: "Renamed" });
    expect(changed.status).toBe(409);

    const named = await send("POST", `/v1/review/${setUp.contactId}/approve`, setUp.as, {
      runId: setUp.runId,
      campaignId: setUp.campaign.id,
    });
    expect(named.status).toBe(409);
    expect(await named.json()).toMatchObject({ error: { code: "campaign.archived" } });
    // Approving without naming a campaign never picks an archived one.
    const picked = await send("POST", `/v1/review/${setUp.contactId}/approve`, setUp.as, {
      runId: setUp.runId,
    });
    expect(picked.status).toBe(422);
    expect(await picked.json()).toMatchObject({ error: { code: "campaign.none_for_persona" } });
    // Its sequence is free again (CR-123, FLOW-8): enrolling there by hand is an
    // enrolment outside any campaign (this workspace has its own footer), and
    // claims no company for the archived campaign.
    const manual = await send("POST", `/v1/sequences/${setUp.sequenceId}/enrollments`, setUp.as, {
      email: "lena@kiln.example",
      mailboxId: setUp.mailboxId,
      timeZone: "Europe/Berlin",
    });
    expect(manual.status).toBe(201);
    const claims = await db().forWorkspace(setUp.workspaceId).select(companyClaims);
    expect(claims.filter((claim) => claim.campaignId === setUp.campaign.id)).toEqual([]);
    // And a new campaign may take it.
    const again = await campaignOf(setUp.as, {
      personaId: setUp.persona.id,
      sequenceId: setUp.sequenceId,
      mailboxIds: [setUp.mailboxId],
      footer: FOOTER,
    });
    expect(again.status).toBe("draft");
    expect(again.id).not.toBe(setUp.campaign.id);
  });

  it("CL-SEC-01 archiving needs campaigns.launch, and an unknown campaign is not found", async () => {
    const setUp = await launchedCampaign();
    const launching = { ...setUp.as, deny: "campaigns.launch" as const };
    const path = `/v1/campaigns/${setUp.campaign.id}/archive`;
    expect((await send("POST", path, launching)).status).toBe(403);
    expect((await send("POST", `/v1/campaigns/${newId("cmp")}/archive`, setUp.as)).status).toBe(
      404,
    );
    expect(await claimsOf(setUp.workspaceId)).toEqual([]);
  });
});
