// CR-189: whoever writes the next first email sees which reasons brought replies and what people changed.
import { RESULTS_REASON_PEOPLE_MIN } from "@ce/core/constants";
import { angleReviews, resultCounts } from "@ce/db";
import { describe, expect, it } from "vitest";
import { ALL_CAMPAIGNS, dayOf } from "../../results/keys.ts";
import { reasonLines } from "../../results/why-now.ts";
import { addPerson, anglesIn, prospect, takeEmail, written } from "../fixtures/first-emails.ts";
import { askNow, typeNow } from "../fixtures/improve.ts";
import {
  answers,
  research,
  researchedAs,
  settle,
  useResearchTasks,
  type Study,
} from "../fixtures/research.ts";
import { clock, db, Worker } from "../fixtures/tasks-api.ts";

useResearchTasks();

const counted = async (
  { workspaceId }: Pick<Study, "workspaceId">,
  key: string,
  [contacted, replied, positive]: readonly [number, number, number],
) => {
  await db()
    .forWorkspace(workspaceId)
    .insert(resultCounts, {
      ...{ campaign: ALL_CAMPAIGNS, day: dayOf(clock.now()), dimension: "why_now", key },
      ...{ label: null, sent: contacted, contacted, replied, positive },
      ...{ unsubscribed: 0, drafts: 0, unedited: 0 },
    });
};

/** Two people at one company, the first already written to. */
async function writtenToOne() {
  const each = await prospect();
  await addPerson(each, { name: "Mia Lund", email: null, title: "Studio Lead" });
  await research(each);
  await researchedAs(each, answers(each));
  const { worker, task } = await takeEmail(each.person);
  const outcome = await worker.result(task, written());
  expect(outcome.code, outcome.message).toBe("task.accepted");
  await settle(each);
  const [angle] = await anglesIn(each.workspaceId);
  if (angle === undefined) throw new Error("no email was written");
  const review = async (over: Partial<typeof angleReviews.$inferInsert>) => {
    const { contactId, runId, companyId, personaId, personaVersion } = angle;
    await db()
      .forWorkspace(each.workspaceId)
      .insert(angleReviews, {
        ...{ contactId, runId, companyId, personaId, personaVersion },
        ...{ sequenceId: null, mailboxId: null, enrollmentId: null, groupId: null },
        ...{ reviewedBy: each.person.userId, reviewedAt: clock.now() },
        ...{ decision: "rejected" as const, reason: "wrong_angle", edited: false, slots: null },
        ...over,
      });
  };
  return { each, angle, review };
}

describe("what earlier emails taught", () => {
  it("CR-189 reasons are told with their replies, the best first, once enough people were written to", async () => {
    const { each, angle, review } = await writtenToOne();
    await review({ decision: "approved", reason: null, edited: true, slots: angle.slots });
    const enough = RESULTS_REASON_PEOPLE_MIN;
    await counted(each, "like_our_customers", [enough * 2, 6, 0]);
    await counted(each, "said_so", [enough, 6, 3]);
    await counted(each, "uses_a_tool", [enough - 1, 20, 20]);
    const lines = await reasonLines(db().forWorkspace(each.workspaceId), clock.now());
    expect(lines.map((line) => line.split(" ")[1])).toEqual(["said_so", "like_our_customers"]);
    expect(lines[0]).toContain("30 people, 20.0% replied, 10.0% with interest");
    const { work } = await takeEmail(each.person);
    expect(work.material).toContain(lines.join("\n"));
    await askNow(each.person, (await typeNow(each.person, "write_first_email")).id);
    const improve = await new Worker(each.person).ask();
    expect(improve.work?.material).toContain("How they did, by why they were written");
  });

  it("CR-189 a person's change is shown to the next writer, as words about others", async () => {
    const { each, angle, review } = await writtenToOne();
    const ask = "Is that worth a look?";
    await review({
      decision: "approved",
      reason: null,
      edited: true,
      slots: { ...angle.slots, ask },
    });
    const { work } = await takeEmail(each.person);
    expect(work.material).toContain(
      `Changed, written because something_changed: ask: "${angle.slots["ask"] ?? ""}" became "${ask}"`,
    );
    expect(work.material).toContain("never use it as a fact");
  });

  it("CR-189 an email turned down is shown with why", async () => {
    const { each, review } = await writtenToOne();
    await review({});
    const { work } = await takeEmail(each.person);
    expect(work.material).toContain(
      "Turned down as wrong_angle, written because something_changed",
    );
  });
});
