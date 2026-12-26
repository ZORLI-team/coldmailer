// CR-139: A/B subjects are checked as templates; a launched campaign keeps
// a pool and a footer; an archived persona or sequence cannot be chosen; a
// campaign's sequence enrols by hand only from the campaign's pool.
import { eq, personas, sequences, settings } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  campaignOf,
  db,
  domainIn,
  FOOTER,
  launchedCampaign,
  mailboxFor,
  send,
  sequenceFor,
  useRecordedWorkflows,
  useReview,
  waitingAngle,
} from "./fixtures/campaigns.ts";

useReview();
useRecordedWorkflows();

const codeOf = async (response: Response) =>
  (await response.json<{ error: { code: string } }>()).error.code;

describe("campaign edits", () => {
  it("CR-139 refuses an A/B subject with a malformed slot", async () => {
    const setUp = await launchedCampaign();
    const typo = await send("PUT", `/v1/campaigns/${setUp.campaign.id}`, setUp.as, {
      subjects: ["Hi {{first_name}", "A note for {{company}}"],
    });
    expect(typo.status).toBe(400);
    const fine = await send("PUT", `/v1/campaigns/${setUp.campaign.id}`, setUp.as, {
      subjects: ["Hi {{first_name}}", "A note for {{company?}}"],
    });
    expect(fine.status).toBe(200);
  });

  it("CR-220 a draft keeps its sequence while people approved into it wait for the launch", async () => {
    const setUp = await waitingAngle();
    await domainIn(setUp.workspaceId);
    const [first, second] = [await sequenceFor(setUp.as), await sequenceFor(setUp.as)];
    const draft = await campaignOf(setUp.as, {
      personaId: setUp.persona.id,
      sequenceId: first,
      mailboxIds: [await mailboxFor(setUp.as)],
      footer: FOOTER,
    });
    const swap = (sequenceId: string) =>
      send("PUT", `/v1/campaigns/${draft.id}`, setUp.as, { sequenceId });
    expect((await swap(second)).status).toBe(200);
    const approved = await send("POST", `/v1/review/${setUp.contactId}/approve`, setUp.as, {
      runId: setUp.runId,
      campaignId: draft.id,
    });
    expect(approved.status).toBe(200);
    const refused = await swap(first);
    expect(refused.status).toBe(409);
    expect(await codeOf(refused)).toBe("campaign.sequence_has_people");
    expect((await swap(second)).status).toBe(200);
  });

  it("CR-220 follow-ups and subject lines may use every slot written for a person, and no other", async () => {
    const setUp = await waitingAngle();
    await domainIn(setUp.workspaceId);
    const campaign = await campaignOf(setUp.as, {
      personaId: setUp.persona.id,
      sequenceId: await sequenceFor(setUp.as, undefined, ["Hi,\n\n{{ai:follow_up_1}}"]),
      mailboxIds: [await mailboxFor(setUp.as)],
      footer: FOOTER,
    });
    expect(campaign).toMatchObject({ ready: true });
    const changed = await send("PUT", `/v1/campaigns/${campaign.id}`, setUp.as, {
      subjects: ["{{ai:shout}}"],
    });
    const { checks } = await changed.json<{
      checks: { problem: string | null; slots: string[] }[];
    }>();
    expect(checks).toContainEqual(
      expect.objectContaining({ problem: "sequence_slots", slots: ["shout"] }),
    );
  });

  it("CR-139 a launched campaign cannot lose its pool or its footer", async () => {
    const setUp = await launchedCampaign();
    const path = `/v1/campaigns/${setUp.campaign.id}`;
    const empty = await send("PUT", path, setUp.as, { mailboxIds: [] });
    expect(empty.status).toBe(422);
    expect(await codeOf(empty)).toBe("campaign.launch_checks_failed");
    // CR-164: with no workspace footer to fall back to.
    const data = db();
    await data.batch([
      data
        .forWorkspace(setUp.workspaceId)
        .delete(settings, eq(settings.section, "compliance_footer")),
    ]);
    const unfooted = await send("PUT", path, setUp.as, { footer: null });
    expect(unfooted.status).toBe(422);
    const renamed = await send("PUT", path, setUp.as, { name: "Renamed" });
    expect(renamed.status).toBe(200);
  });

  it("CR-139 an archived persona or sequence cannot be chosen for a campaign", async () => {
    const setUp = await waitingAngle();
    const mailboxId = await mailboxFor(setUp.as);
    const sequenceId = await sequenceFor(setUp.as);
    const data = db();
    await data.batch([
      data
        .forWorkspace(setUp.workspaceId)
        .update(sequences, { archivedAt: Date.now() }, eq(sequences.id, sequenceId)),
    ]);
    const body = {
      name: "Agency finance leads",
      personaId: setUp.persona.id,
      sequenceId,
      mailboxIds: [mailboxId],
      footer: FOOTER,
    };
    const archivedSequence = await send("POST", "/v1/campaigns", setUp.as, body);
    expect(archivedSequence.status).toBe(409);
    expect(await codeOf(archivedSequence)).toBe("campaign.reference_archived");
    await data.batch([
      data
        .forWorkspace(setUp.workspaceId)
        .update(personas, { archivedAt: Date.now() }, eq(personas.id, setUp.persona.id)),
    ]);
    const archivedPersona = await send("POST", "/v1/campaigns", setUp.as, {
      ...body,
      sequenceId: await sequenceFor(setUp.as),
    });
    expect(archivedPersona.status).toBe(409);
    expect(await codeOf(archivedPersona)).toBe("campaign.reference_archived");
  });

  it("CR-139 enrolling by hand in a campaign's sequence needs a mailbox of its pool", async () => {
    const setUp = await launchedCampaign();
    const outside = await mailboxFor(setUp.as);
    const path = `/v1/sequences/${setUp.sequenceId}/enrollments`;
    const refused = await send("POST", path, setUp.as, {
      email: "lee@contoso.example",
      mailboxId: outside,
      timeZone: "Europe/London",
    });
    expect(refused.status).toBe(403);
    expect(await codeOf(refused)).toBe("sequence.mailbox_not_in_pool");
    const fromPool = await send("POST", path, setUp.as, {
      email: "lee@contoso.example",
      mailboxId: setUp.mailboxId,
      timeZone: "Europe/London",
    });
    expect(fromPool.status).toBe(201);
  });
});
