// CR-123 PERF-9: launching, resuming or archiving a large campaign handles
// at most CAMPAIGN_FANOUT_BATCH_SIZE enrolments per queue message; the rest
// go on in `campaign.batch_queued` follow-ups, each starting where the last
// batch ended, until none are left.
import { CAMPAIGN_FANOUT_BATCH_SIZE } from "@ce/core/constants";
import type { EventEnvelope } from "@ce/core/events";
import { newId, type Id } from "@ce/core/ids";
import { asc, campaigns, companyClaims, enrollments, eq, outboxEvents } from "@ce/db";
import { describe, expect, it } from "vitest";
// The registry first, as the Worker loads it.
import "../../events/handlers/index.ts";
import {
  clock,
  db,
  eventOf,
  handle,
  handlerDeps,
  provisionedWorkspace,
  useSend,
} from "../sequences/fixtures/sequences.ts";
import { batchContinuer, enrollmentsStopper, enrollmentWaker } from "./handlers.ts";

useSend();

function campaignRow(sequenceId: string, campaignId: string, archivedAt: number | null = null) {
  return {
    id: campaignId,
    name: "Agency finance leads",
    offerId: null,
    personaId: newId("prs"),
    personaVersion: 1,
    sequenceId,
    subjects: [],
    status: archivedAt === null ? ("active" as const) : ("archived" as const),
    archivedAt,
    createdBy: "usr_owner",
    updatedBy: "usr_owner",
  };
}

/** A campaign's sequence with one more live enrolment than a batch holds, inserted as stored. */
async function largeSequence(count = CAMPAIGN_FANOUT_BATCH_SIZE + 1) {
  const { workspaceId } = await provisionedWorkspace();
  const sequenceId = newId("seq");
  const campaignId = newId("cmp");
  const database = db();
  const workspace = database.forWorkspace(workspaceId);
  await database.batch([workspace.insert(campaigns, campaignRow(sequenceId, campaignId))]);
  const rows = Array.from({ length: count }, (_, at) =>
    workspace.insert(enrollments, {
      id: newId("enr"),
      sequenceId,
      sequenceVersion: 1,
      mailboxId: newId("mbx"),
      address: `person${String(at)}@northwind.example`,
      addressHash: `hash${String(at)}`,
      name: null,
      companyDomain: "northwind.example",
      contactId: null,
      companyId: null,
      timeZone: "America/New_York",
      values: { data: {}, ai: {} },
      status: "active",
      stepsSent: 0,
      rfcMessageIds: [],
      repliesSeenAt: clock.now(),
      sendAttempts: 0,
      enrolledBy: "usr_owner",
    }),
  );
  await database.batch(rows);
  const ids = (await workspace.select(enrollments, { orderBy: [asc(enrollments.id)] })).map(
    (row) => row.id,
  );
  return { workspaceId, sequenceId, campaignId, ids };
}

async function queuedBatches(workspaceId: Id<"ws">): Promise<EventEnvelope[]> {
  const rows = await db()
    .forWorkspace(workspaceId)
    .select(outboxEvents, { where: eq(outboxEvents.type, "campaign.batch_queued") });
  return rows.map((row) => eventOf(row.type, workspaceId, row.payload as Record<string, unknown>));
}

describe("waking or stopping a large campaign's enrolments", () => {
  it("CR-123 PERF-9 a launch wakes one batch, then a follow-up wakes the rest", async () => {
    const { workspaceId, sequenceId, campaignId, ids } = await largeSequence();
    const deps = handlerDeps();
    const launched = eventOf("campaign.launched", workspaceId, { campaignId, sequenceId });
    await handle(enrollmentWaker(deps), launched);
    expect(deps.runs$.woken).toEqual(ids.slice(0, CAMPAIGN_FANOUT_BATCH_SIZE));
    const [next] = await queuedBatches(workspaceId);
    expect(next?.payload).toEqual({
      campaignId,
      sequenceId,
      action: "wake",
      after: ids[CAMPAIGN_FANOUT_BATCH_SIZE - 1],
    });
    if (next === undefined) throw new Error("no follow-up batch");
    await handle(batchContinuer(deps), next);
    expect(deps.runs$.woken).toEqual(ids);
    expect(await queuedBatches(workspaceId)).toHaveLength(1);
  });

  it("CR-123 PERF-9 an archive stops one batch, then a follow-up stops the rest and releases claims", async () => {
    const { workspaceId, sequenceId, campaignId, ids } = await largeSequence();
    const database = db();
    const workspace = database.forWorkspace(workspaceId);
    await database.batch([
      workspace.insert(companyClaims, {
        campaignId,
        companyDomain: "northwind.example",
        companyId: null,
        enrollmentId: ids[0] ?? null,
        claimedBy: "usr_owner",
      }),
    ]);
    const deps = handlerDeps();
    const archived = eventOf("campaign.archived", workspaceId, { campaignId, sequenceId });
    await handle(enrollmentsStopper(deps), archived);
    const live = () => workspace.select(enrollments, { where: eq(enrollments.status, "active") });
    expect(await live()).toHaveLength(1);
    expect(await workspace.select(companyClaims)).toHaveLength(1);
    const [next] = await queuedBatches(workspaceId);
    expect(next?.payload).toMatchObject({ action: "stop" });
    if (next === undefined) throw new Error("no follow-up batch");
    await handle(batchContinuer(deps), next);
    expect(await live()).toEqual([]);
    expect(await workspace.select(companyClaims)).toEqual([]);
    expect(deps.runs$.woken).toEqual(ids);
  });

  it("CR-139 an old campaign's archive leaves the enrolments of the campaign now running its sequence", async () => {
    const { workspaceId, sequenceId, ids } = await largeSequence(1);
    const database = db();
    const workspace = database.forWorkspace(workspaceId);
    // The sequence was another campaign's first, archived before these enrolments.
    const oldId = newId("cmp");
    await database.batch([workspace.insert(campaigns, campaignRow(sequenceId, oldId, 1))]);
    const deps = handlerDeps();
    const event = { campaignId: oldId, sequenceId };
    await handle(enrollmentsStopper(deps), eventOf("campaign.archived", workspaceId, event));
    await handle(enrollmentWaker(deps), eventOf("campaign.launched", workspaceId, event));
    const live = await workspace.select(enrollments, { where: eq(enrollments.status, "active") });
    expect(live.map((row) => row.id)).toEqual(ids);
    expect(deps.runs$.woken).toEqual([]);
  });
});
