// CR-241: first emails that meet every item of a checklist an admin turned on
// are approved without being read; everything else waits for a person.
import { AUTO_APPROVE_READ_FIRST_MIN, AUTO_APPROVE_SCORE } from "@ce/core/constants";
import { MS_PER_DAY } from "@ce/core/time";
import { angleReviews, angles, auditLog, campaigns, contactEmails, eq, fitScores } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  missed,
  read,
  RULES,
  run,
  runOf,
  save,
  trusted,
  useNoChecklist,
  view,
  waits,
} from "../fixtures/auto.ts";
import { addEmail, approve, campaignWith, doTo, enrolledIn, started } from "../fixtures/groups.ts";
import { clock, db, send, SLOTS, useRecordedWorkflows, useReview } from "../fixtures/review.ts";

useReview();
useRecordedWorkflows();
useNoChecklist();

describe("the checklist for approving automatically", () => {
  it("CR-241 is off until someone who may change settings turns it on, and each change is audited", async () => {
    const each = await campaignWith(1);
    await read(each);
    expect(await view(each)).toMatchObject({
      enabled: false,
      version: 0,
      minScore: 80,
      perDay: 25,
    });
    expect((await run()).approved).toBe(0);
    const deny = { ...each.as, deny: "settings.update" as const };
    const body = { ...RULES, version: 0 };
    expect((await send("PUT", "/v1/auto-approval", deny, body)).status).toBe(403);
    expect((await send("PUT", "/v1/auto-approval", each.as, body)).status).toBe(200);
    expect((await send("PUT", "/v1/auto-approval", each.as, body)).status).toBe(409);
    const few = { ...body, version: 1, readFirst: AUTO_APPROVE_READ_FIRST_MIN - 1 };
    expect((await send("PUT", "/v1/auto-approval", each.as, few)).status).toBe(400);
    const log = await db()
      .forWorkspace(each.workspaceId)
      .select(auditLog, { where: eq(auditLog.action, "auto_approval.changed") });
    expect(log).toMatchObject([{ actor: each.as.userId, after: { enabled: true } }]);
  });

  it("CR-241 approves an email that meets every item, as the person who turned it on, and says so", async () => {
    const each = await trusted();
    const contactId = await addEmail(each);
    expect(await missed(each, contactId)).toEqual({ missed: [] });
    expect((await run()).approved).toBe(1);
    const [review] = await db()
      .forWorkspace(each.workspaceId)
      .select(angleReviews, { where: eq(angleReviews.contactId, contactId) });
    expect(review).toMatchObject({
      decision: "approved",
      automatic: true,
      edited: false,
      reviewedBy: each.as.userId,
    });
    expect(await enrolledIn(each.workspaceId, [contactId])).toMatchObject([
      { sequenceId: each.sequenceId, mailboxId: each.mailboxId, status: "active" },
    ]);
    expect(await missed(each, contactId)).toBeNull();
    expect(await view(each)).toMatchObject({
      approvedToday: 1,
      unsent: 1,
      newest: [{ contactId, waiting: true }],
    });
  });

  it("CR-241 leaves an email that misses an item, and names the item", async () => {
    const each = await trusted();
    const workspace = db().forWorkspace(each.workspaceId);
    const flagged = await addEmail(each, { status: "flagged" });
    const low = await addEmail(each);
    await workspace.update(
      fitScores,
      { score: AUTO_APPROVE_SCORE - 1 },
      eq(fitScores.runId, await runOf(each, low)),
    );
    const risky = await addEmail(each, { emailStatus: "risky" });
    const guessed = await addEmail(each);
    await workspace.update(
      contactEmails,
      { source: "pattern", reason: "pattern_match" },
      eq(contactEmails.contactId, guessed),
    );
    const nowhere = await addEmail(each, { timeZone: null });
    const edited = await addEmail(each);
    const change = await send("PUT", `/v1/review/${edited}/email`, each.as, {
      runId: await runOf(each, edited),
      slots: { ...SLOTS, ask: "Is that worth a short call?" },
    });
    expect(change.status).toBe(200);
    const expected = [
      [flagged, "writing"],
      [low, "score"],
      [risky, "address"],
      [guessed, "address"],
      [nowhere, "time_zone"],
      [edited, "writing"],
    ] as const;
    for (const [contactId, item] of expected)
      expect(await missed(each, contactId)).toEqual({ missed: [item] });
    expect((await run()).approved).toBe(0);
    for (const [contactId] of expected) expect(await waits(each, contactId)).toBe(true);
    // A guessed address goes once the workspace allows it.
    await save(each, { allowGuessed: true });
    expect((await run()).approved).toBe(1);
    expect(await waits(each, guessed)).toBe(false);
  });

  it("CR-243 leaves an address an agent gave, even when guessed ones will do", async () => {
    const each = await trusted({ allowGuessed: true });
    const contactId = await addEmail(each);
    const workspace = db().forWorkspace(each.workspaceId);
    const from = (source: "agent" | "import") =>
      workspace.update(contactEmails, { source }, eq(contactEmails.contactId, contactId));
    await from("agent");
    expect(await missed(each, contactId)).toEqual({ missed: ["address"] });
    expect((await run()).approved).toBe(0);
    await from("import");
    expect((await run()).approved).toBe(1);
  });

  it("CR-241 waits until enough of the campaign's emails were read, and one change starts the count again", async () => {
    const each = await campaignWith(1);
    await save(each);
    await read(each, AUTO_APPROVE_READ_FIRST_MIN - 1);
    expect((await run()).approved).toBe(0);
    expect((await view(each)).campaigns).toMatchObject([
      { campaignId: each.campaign.id, read: AUTO_APPROVE_READ_FIRST_MIN - 1 },
    ]);
    await read(each, 1);
    expect((await run()).approved).toBe(1);
    const contactId = await addEmail(each);
    clock.advance(1);
    const slots = { ...SLOTS, ask: "Is that worth a short call?" };
    const at = { contactId, runId: await runOf(each, contactId) };
    expect((await approve(each, at, { slots })).status).toBe(200);
    const next = await addEmail(each);
    expect(await missed(each, next)).toEqual({ missed: ["read"] });
    expect((await run()).approved).toBe(0);
    // Other instructions write other emails, which nobody has read yet.
    await read(each);
    const rewritten = await addEmail(each, { writtenWith: "write_first_email.v2" });
    expect(await missed(each, rewritten)).toEqual({ missed: ["read"] });
    expect((await run()).approved).toBe(1);
    expect(await waits(each, rewritten)).toBe(true);
  });

  it("CR-241 what it approved never counts as read, and a rejection stops it", async () => {
    const each = await trusted();
    await addEmail(each);
    await run();
    const bad = await addEmail(each);
    clock.advance(1);
    const rejected = await send("POST", `/v1/review/${bad}/reject`, each.as, {
      runId: await runOf(each, bad),
      reason: "wrong_person",
    });
    expect(rejected.status).toBe(200);
    await addEmail(each);
    expect((await run()).approved).toBe(0);
    expect((await view(each)).campaigns).toMatchObject([{ read: 0 }]);
  });

  it("CR-241 keeps to the day's number, and goes on a day later", async () => {
    const each = await trusted({ perDay: 2 });
    for (let at = 0; at < 3; at += 1) await addEmail(each);
    expect((await run()).approved).toBe(2);
    expect((await run()).approved).toBe(0);
    clock.advance(MS_PER_DAY);
    expect((await run()).approved).toBe(1);
  });

  it("CR-241 leaves emails of a group being read, and a campaign that is not running", async () => {
    const each = await trusted();
    const first = await addEmail(each);
    await addEmail(each);
    const group = await started(each);
    expect(await missed(each, first)).toEqual({ missed: ["group"] });
    expect((await run()).approved).toBe(0);
    await doTo(each.as, group.id, "stop");
    expect((await run()).approved).toBe(0);
    const later = await addEmail(each);
    const workspace = db().forWorkspace(each.workspaceId);
    await workspace.update(campaigns, { status: "paused" }, eq(campaigns.id, each.campaign.id));
    expect(await missed(each, later)).toEqual({ missed: ["campaign"] });
    expect((await run()).approved).toBe(0);
  });

  it("CR-241 one that is refused waits for a person and is not tried again", async () => {
    const each = await trusted();
    const contactId = await addEmail(each);
    const workspace = db().forWorkspace(each.workspaceId);
    const [email] = await workspace.select(contactEmails, {
      where: eq(contactEmails.contactId, contactId),
    });
    if (email === undefined) throw new Error("no address");
    // Free mail is valid, and still may not be enrolled.
    await workspace.update(
      contactEmails,
      { checks: { ...email.checks, freeMail: true } },
      eq(contactEmails.contactId, contactId),
    );
    expect((await run()).approved).toBe(0);
    expect(await missed(each, contactId)).toEqual({ missed: ["refused"] });
    const [angle] = await workspace.select(angles, { where: eq(angles.contactId, contactId) });
    expect(angle?.autoRefused).toBe("review.not_enrollable");
  });
});
