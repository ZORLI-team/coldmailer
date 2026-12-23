// T-053: campaigns (F-042). A campaign ties an offer, a persona version, a
// sequence, a mailbox pool and its footer; it launches only once its checks
// pass (AC-F042-1); the review queue approves into it from its pool; the
// first campaign to enrol at a company holds it (AC-F042-2). Reading needs
// resources.read; creating, changing, launching and pausing campaigns.launch.
import { newId, type Id } from "@ce/core/ids";
import { companyClaims, enrollments, eq, settings } from "@ce/db";
import { describe, expect, it } from "vitest";
import { resourceUsage } from "../../platform/ownership/index.ts";
import {
  campaignOf,
  contactWithAngle,
  db,
  domainIn,
  eventsOf,
  FOOTER,
  launchedCampaign,
  mailboxFor,
  send,
  sequenceFor,
  sequenceRuns,
  SLOTS,
  useRecordedWorkflows,
  useReview,
  waitingAngle,
  type CampaignAnswer,
} from "./fixtures/campaigns.ts";

useReview();
useRecordedWorkflows();

const problemsOf = (campaign: CampaignAnswer) =>
  campaign.checks.filter((each) => !each.ok).map((each) => each.problem);

const noWorkspaceFooter = (workspaceId: Id<"ws">) =>
  db().forWorkspace(workspaceId).delete(settings, eq(settings.section, "compliance_footer"));

describe("/v1/campaigns", () => {
  it("AC-F042-1 CR-139 a campaign launches only once the main domain is named, its mailboxes and domains pass checks and its footer is set", async () => {
    const setUp = await waitingAngle();
    const mailboxId = await mailboxFor(setUp.as);
    const sequenceId = await sequenceFor(setUp.as);
    // CR-164: the workspace's footer would do, so this campaign has neither.
    await noWorkspaceFooter(setUp.workspaceId);
    const draft = await campaignOf(setUp.as, {
      personaId: setUp.persona.id,
      sequenceId,
      mailboxIds: [mailboxId],
    });
    expect(draft).toMatchObject({ status: "draft", ready: false });
    expect(problemsOf(draft)).toEqual(["main_domain_unset", "domain_not_added", "footer_missing"]);

    const refused = await send("POST", `/v1/campaigns/${draft.id}/launch`, setUp.as);
    expect(refused.status).toBe(422);
    expect(await refused.json()).toMatchObject({
      error: { code: "campaign.launch_checks_failed" },
    });

    await domainIn(setUp.workspaceId);
    const footed = await send("PUT", `/v1/campaigns/${draft.id}`, setUp.as, { footer: FOOTER });
    expect(footed.status).toBe(200);
    expect(await footed.json<CampaignAnswer>()).toMatchObject({ ready: true, footer: FOOTER });

    const launched = await send("POST", `/v1/campaigns/${draft.id}/launch`, setUp.as);
    expect(launched.status).toBe(200);
    expect(await launched.json()).toMatchObject({ status: "active", ready: true });
    expect(await eventsOf(setUp.workspaceId, "campaign.launched")).toEqual([
      {
        subject: `campaign:${draft.id}`,
        actor: setUp.as.userId,
        payload: { campaignId: draft.id, sequenceId },
      },
    ]);
    const again = await send("POST", `/v1/campaigns/${draft.id}/launch`, setUp.as);
    expect(again.status).toBe(409);
  });

  it("AC-F042-1 an empty pool, a failing domain and a sequence needing slots no angle fills fail the checks", async () => {
    const setUp = await waitingAngle();
    await domainIn(setUp.workspaceId, "trybrightside.example", "failing");
    const custom = await sequenceFor(
      setUp.as,
      "Hi {{first_name}},\n\n{{ai:opener}} {{ai:hours_saved}}",
    );
    const empty = await campaignOf(setUp.as, {
      personaId: setUp.persona.id,
      sequenceId: custom,
      footer: FOOTER,
    });
    expect(problemsOf(empty)).toEqual(["pool_empty", "sequence_slots"]);
    expect(empty.checks.find((each) => each.key === "sequence")?.slots).toEqual(["hours_saved"]);
    const pooled = await send("PUT", `/v1/campaigns/${empty.id}`, setUp.as, {
      mailboxIds: [await mailboxFor(setUp.as)],
    });
    expect(problemsOf(await pooled.json<CampaignAnswer>())).toEqual([
      "domain_failing",
      "sequence_slots",
    ]);
    // A sequence runs in one campaign only.
    const twice = await send("POST", "/v1/campaigns", setUp.as, {
      name: "Second",
      personaId: setUp.persona.id,
      sequenceId: custom,
    });
    expect(twice.status).toBe(409);
  });

  it("AC-F041-1 AC-F042-2 approving enrols into the persona's campaign from its pool and claims the company", async () => {
    const setUp = await launchedCampaign();
    const approved = await send("POST", `/v1/review/${setUp.contactId}/approve`, setUp.as, {
      runId: setUp.runId,
    });
    expect(approved.status).toBe(200);
    const decision = await approved.json<{ enrollmentId: string; sequenceId: string }>();
    expect(decision.sequenceId).toBe(setUp.sequenceId);
    const [enrolled] = await db()
      .forWorkspace(setUp.workspaceId)
      .select(enrollments, { where: eq(enrollments.id, decision.enrollmentId) });
    expect(enrolled).toMatchObject({
      sequenceId: setUp.sequenceId,
      mailboxId: setUp.mailboxId,
      companyId: setUp.companyId,
      values: { ai: SLOTS },
    });
    expect(sequenceRuns.started.map((each) => each.enrollmentId)).toContain(decision.enrollmentId);
    const claims = await db().forWorkspace(setUp.workspaceId).select(companyClaims);
    expect(claims).toMatchObject([
      {
        companyDomain: "northwind.example",
        companyId: setUp.companyId,
        campaignId: setUp.campaign.id,
        enrollmentId: decision.enrollmentId,
      },
    ]);
    expect(await eventsOf(setUp.workspaceId, "company.claimed")).toMatchObject([
      { payload: { campaignId: setUp.campaign.id, enrollmentId: decision.enrollmentId } },
    ]);
    const listed = await send("GET", `/v1/campaigns/${setUp.campaign.id}/enrollments`, setUp.as);
    expect(await listed.json()).toMatchObject({
      items: [{ id: decision.enrollmentId, needsALook: false }],
    });
  });

  it("CR-123 FLOW-6 a colleague approving sends from the personal mailbox its owner put in the pool; enrolling by hand from it stays refused", async () => {
    const setUp = await waitingAngle();
    const mine = await mailboxFor(setUp.as, "personal");
    await domainIn(setUp.workspaceId);
    const sequenceId = await sequenceFor(setUp.as);
    const campaign = await campaignOf(setUp.as, {
      personaId: setUp.persona.id,
      sequenceId,
      mailboxIds: [mine],
      footer: FOOTER,
    });
    expect((await send("POST", `/v1/campaigns/${campaign.id}/launch`, setUp.as)).status).toBe(200);
    const colleague = { ...setUp.as, userId: `colleague-${crypto.randomUUID()}` };
    const approved = await send("POST", `/v1/review/${setUp.contactId}/approve`, colleague, {
      runId: setUp.runId,
    });
    expect(approved.status).toBe(200);
    const { enrollmentId } = await approved.json<{ enrollmentId: string }>();
    const [enrolled] = await db()
      .forWorkspace(setUp.workspaceId)
      .select(enrollments, { where: eq(enrollments.id, enrollmentId) });
    expect(enrolled).toMatchObject({ mailboxId: mine, enrolledBy: colleague.userId });
    const byHand = await send("POST", `/v1/sequences/${sequenceId}/enrollments`, colleague, {
      email: "lee@contoso.example",
      mailboxId: mine,
      timeZone: "Europe/London",
    });
    expect(byHand.status).toBe(403);
    expect((await byHand.json<{ error: { code: string } }>()).error.code).toBe(
      "sequence.mailbox_not_allowed",
    );
  });

  it("AC-F042-2 another campaign sees the company held and cannot enrol anyone there", async () => {
    const setUp = await launchedCampaign();
    expect(
      (
        await send("POST", `/v1/review/${setUp.contactId}/approve`, setUp.as, {
          runId: setUp.runId,
        })
      ).status,
    ).toBe(200);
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
    const refused = await send("POST", `/v1/review/${colleague}/approve`, setUp.as, {
      runId: setUp.runId,
      campaignId: other.id,
    });
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({
      error: { code: "campaign.company_claimed", details: { campaignId: setUp.campaign.id } },
    });
    // The warning: the directory names the campaign holding the company.
    const directory = await send(
      "GET",
      `/v1/campaigns/directory?companyIds=${setUp.companyId}&contactIds=${colleague}`,
      setUp.as,
    );
    expect(await directory.json()).toMatchObject({
      contacts: [{ id: colleague, name: "Daniel Okafor", companyId: setUp.companyId }],
      companies: [
        {
          id: setUp.companyId,
          campaign: { id: setUp.campaign.id, name: "Agency finance leads", status: "active" },
        },
      ],
    });
    // The holding campaign enrols the colleague as usual.
    const held = await send("POST", `/v1/review/${colleague}/approve`, setUp.as, {
      runId: setUp.runId,
      campaignId: setUp.campaign.id,
    });
    expect(held.status).toBe(200);
  });

  it("AC-F042-1 approving needs a campaign for the persona and a pool mailbox that can send", async () => {
    const setUp = await waitingAngle();
    const none = await send("POST", `/v1/review/${setUp.contactId}/approve`, setUp.as, {
      runId: setUp.runId,
    });
    expect(none.status).toBe(422);
    expect(await none.json()).toMatchObject({ error: { code: "campaign.none_for_persona" } });
    await campaignOf(setUp.as, {
      personaId: setUp.persona.id,
      sequenceId: await sequenceFor(setUp.as),
    });
    const empty = await send("POST", `/v1/review/${setUp.contactId}/approve`, setUp.as, {
      runId: setUp.runId,
    });
    expect(empty.status).toBe(409);
    expect(await empty.json()).toMatchObject({ error: { code: "campaign.no_mailbox" } });
  });

  it("CL-SEC-01 reading needs resources.read and changing campaigns.launch", async () => {
    const setUp = await launchedCampaign();
    const reading = { ...setUp.as, deny: "resources.read" as const };
    expect((await send("GET", "/v1/campaigns", reading)).status).toBe(403);
    expect((await send("GET", `/v1/campaigns/${setUp.campaign.id}`, reading)).status).toBe(403);
    expect((await send("GET", "/v1/campaigns/do-not-contact", reading)).status).toBe(403);
    const launching = { ...setUp.as, deny: "campaigns.launch" as const };
    expect((await send("POST", `/v1/campaigns/${setUp.campaign.id}/pause`, launching)).status).toBe(
      403,
    );
    expect(
      (await send("PUT", `/v1/campaigns/${setUp.campaign.id}`, launching, { name: "X" })).status,
    ).toBe(403);
    expect(
      (await send("POST", "/v1/campaigns/do-not-contact/import", launching, { csv: "a.example" }))
        .status,
    ).toBe(403);
    expect((await send("GET", `/v1/campaigns/${newId("cmp")}`, setUp.as)).status).toBe(404);
    const listed = await send("GET", "/v1/campaigns", setUp.as);
    expect(await listed.json()).toMatchObject({
      items: [
        {
          id: setUp.campaign.id,
          status: "active",
          persona: { id: setUp.persona.id, version: 1 },
          sequence: { id: setUp.sequenceId, name: "Researched first email" },
        },
      ],
      next: null,
    });
  });

  it("AC-F013-2 the persona, offer and mailboxes a campaign uses are in use, so they stay shared", async () => {
    const setUp = await launchedCampaign();
    const usersOf = (resourceType: string, resourceId: string) =>
      resourceUsage.usersOf(db(), setUp.workspaceId, { resourceType, resourceId });
    expect(await usersOf("persona", setUp.persona.id)).toEqual({ campaigns: [setUp.campaign.id] });
    expect(await usersOf("mailbox", setUp.mailboxId)).toEqual({ campaigns: [setUp.campaign.id] });
    expect(await usersOf("mailbox", newId("mbx"))).toEqual({});
  });
});
