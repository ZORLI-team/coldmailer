// T-053: the demo's campaign: its own sequence written for researched
// angles, the demo offer and persona version, A/B subjects, the footer, a
// pool of the mailboxes that can send, launched; and the do-not-contact
// list. Rewritten (never doubled) when the seed runs again.
import { slotsOf } from "@ce/core/templates";
import {
  campaignMailboxes,
  campaigns,
  companyClaims,
  createDatabase,
  dncDomains,
  eq,
  sequenceSteps,
} from "@ce/db";
import { describe, expect, it } from "vitest";
// The seed first, as the script loads it (the writers import each other).
import { seedDemoDatabase } from "./seed.ts";
import { DEMO_DNC_DOMAINS, demoCampaignId, demoCampaignSequenceId } from "./campaigns-writer.ts";
import { sqliteD1 } from "./fixtures/sqlite-d1.ts";
import { teamMailboxId } from "./team-mailboxes-writer.ts";
import { demoMailboxId } from "./writers.ts";

const NOW = Date.UTC(2026, 10, 17);
const now = () => NOW;
const ANGLE_SLOTS = ["subject", "opener", "bridge", "ask"];

describe("the demo campaign", () => {
  it("T-053 seeds a launched campaign whose sequence uses only the angle writer's slots, once", async () => {
    const sqlite = sqliteD1();
    const db = createDatabase(sqlite.d1, { now });
    await seedDemoDatabase(db, { now });
    const result = await seedDemoDatabase(db, { now });
    const workspace = db.forWorkspace(result.workspaceId);
    expect(await workspace.select(campaigns)).toMatchObject([
      {
        id: demoCampaignId(),
        name: "Agency finance leads",
        offerId: result.data.offer.id,
        personaId: result.data.persona.id,
        personaVersion: result.data.persona.version,
        sequenceId: demoCampaignSequenceId(),
        status: "active",
        launchedAt: NOW - 2 * 24 * 60 * 60 * 1000,
        subjects: ["{{ai:subject}}", "Payment reminders at {{company}}"],
      },
    ]);
    const steps = await workspace.select(sequenceSteps, {
      where: eq(sequenceSteps.sequenceId, demoCampaignSequenceId()),
    });
    expect(steps.map((step) => step.delayDays)).toEqual([0, 3, 4]);
    const aiSlots = slotsOf(...steps.flatMap((step) => [step.subject ?? "", step.body]))
      .filter((slot) => slot.kind === "ai")
      .map((slot) => slot.name);
    expect(aiSlots.every((slot) => ANGLE_SLOTS.includes(slot))).toBe(true);
    expect((await workspace.select(campaignMailboxes)).map((row) => row.mailboxId).sort()).toEqual(
      [demoMailboxId(), teamMailboxId(4)].sort(),
    );
    expect(await workspace.select(companyClaims)).toEqual([]);
    expect((await workspace.select(dncDomains)).map((row) => row.domain).sort()).toEqual(
      [...DEMO_DNC_DOMAINS].sort(),
    );
  });
});
