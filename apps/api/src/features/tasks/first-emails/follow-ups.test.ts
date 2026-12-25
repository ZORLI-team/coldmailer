// CR-197: a campaign's later emails may leave their text to be written for
// each person. The agent that writes the first email then writes them too,
// under the same checks, and they wait in Review together.
import { FOLLOW_UP_MAX_WORDS } from "@ce/core/constants";
import { describe, expect, it } from "vitest";
import { campaignOf } from "../../campaigns/fixtures/campaigns.ts";
import { sequenceFor } from "../../review/fixtures/review.ts";
import { anglesIn, emailTasks, prospect, written } from "../fixtures/first-emails.ts";
import { answers, research, researchedAs, settle, useResearchTasks } from "../fixtures/research.ts";
import { takeWork } from "../fixtures/replies.ts";
import { answerOf, send } from "../fixtures/tasks-api.ts";

useResearchTasks();

const FIRST = "Who sends the invoices until the new person starts?";
const SECOND = "Some studios let InvoiceBot do it, so the new hire can do other work.";
const LATER = "Hi {{first_name}},\n\n{{ai:follow_up_1}}";
const CLOSING = "Last one from me. {{ai:follow_up_2}}";

/** Someone to write to, for a campaign whose later emails are these. */
async function campaignWith(...later: string[]) {
  const each = await prospect();
  await campaignOf(each.person, {
    personaId: each.personaId,
    sequenceId: await sequenceFor(each.person, undefined, later),
  });
  const { runId } = await research(each);
  await researchedAs(each, answers(each));
  return { ...each, runId };
}

describe("follow-ups written for each person", () => {
  it("CR-197 are asked for with the first email, and wait in Review with it", async () => {
    const each = await campaignWith(LATER, CLOSING);
    const { worker, task, work } = await takeWork(each.person);
    expect(work.fields.map(({ name }) => name).slice(-2)).toEqual(["follow_up_1", "follow_up_2"]);
    expect(work.material).toContain(`Sent 3 days after the email before it:\n${LATER}`);
    const missing = await worker.result(task, written({ follow_up_1: FIRST }));
    expect(missing.fields?.map(({ name }) => name)).toEqual(["follow_up_2"]);
    const done = await worker.result(task, written({ follow_up_1: FIRST, follow_up_2: SECOND }));
    expect(done.code, JSON.stringify(done.fields)).toBe("task.accepted");
    await settle(each, true);
    const [angle] = await anglesIn(each.workspaceId);
    expect(angle).toMatchObject({
      status: "ready",
      slots: { follow_up_1: FIRST, follow_up_2: SECOND },
      template: { followUps: ["follow_up_1", "follow_up_2"] },
    });
    const item = await answerOf<{ aiSlots: string[]; followUps: unknown[] }>(
      send("GET", `/v1/review/${each.contactId}`, each.person),
    );
    expect(item.aiSlots.slice(-2)).toEqual(["follow_up_1", "follow_up_2"]);
    expect(item.followUps).toEqual([
      { position: 2, delayDays: 3, subject: null, body: `Hi Daniel,\n\n${FIRST}` },
      { position: 3, delayDays: 3, subject: null, body: `Last one from me. ${SECOND}` },
    ]);
  });

  it("CR-197 are not asked for when the campaign words its own", async () => {
    const each = await campaignWith("Hi {{first_name}}, is this yours to decide?");
    await settle(each, true);
    const [task] = await emailTasks(each);
    expect(task?.fields).toBeNull();
    const { work } = await takeWork(each.person);
    expect(work.material).not.toContain("Write the follow-ups too");
  });

  it("CR-197 are refused when they repeat, say nothing, invent a figure or run long", async () => {
    const each = await campaignWith(LATER);
    const { worker, task } = await takeWork(each.person);
    const refused = async (text: string) => {
      const { fields } = await worker.result(task, written({ follow_up_1: text }));
      return fields?.map(({ name }) => name);
    };
    expect(await refused("Teams like yours often lose hours to invoices each month.")).toEqual([
      "follow_up_1",
    ]);
    expect(await refused("I am just following up. Any thoughts?")).toEqual(["follow_up_1"]);
    expect(await refused("Studios save 37 hours a month.")).toEqual(["follow_up_1"]);
  });

  it("CR-197 have a word limit of their own", async () => {
    const each = await campaignWith(LATER);
    const { worker, task } = await takeWork(each.person);
    const long = `${"so ".repeat(FOLLOW_UP_MAX_WORDS)}long.`;
    const { fields } = await worker.result(task, written({ follow_up_1: long }));
    expect(fields).toMatchObject([{ name: "follow_up_1", code: "too_long" }]);
  });

  it("CR-197 cannot carry the one fact that the first email needs", async () => {
    const each = await campaignWith(LATER);
    const { worker, task } = await takeWork(each.person);
    const outcome = await worker.result(
      task,
      written({
        opener: "Who sends your invoices today?",
        follow_up_1: "I saw that you are hiring a Billing Coordinator.",
      }),
    );
    expect(outcome.fields?.map(({ name }) => name)).toEqual(["facts"]);
  });
});
