// CR-262: when an offer wants something other than a sale, the research, the
// form, the rules, the follow-ups and Review speak of why it fits them, not
// of a problem to sell to; an offer that sells reads as before.
import { describe, expect, it } from "vitest";
import { campaignOf } from "../../campaigns/fixtures/campaigns.ts";
import { sequenceFor } from "../../review/fixtures/review.ts";
import { answers, research, researchedAs, settle, useResearchTasks } from "../fixtures/research.ts";
import { answerOf, send } from "../fixtures/tasks-api.ts";
import { takeWork } from "../fixtures/replies.ts";
import { prospect, takeEmail, writeEmail } from "../fixtures/first-emails.ts";

useResearchTasks();

interface OfferAnswer {
  id: string;
  version: number;
}

/** A company with one person whose offer has this goal; with an email's follow-up left to write. */
async function aimedAt(goal: string) {
  const each = await prospect();
  const { items } = await answerOf<{ items: OfferAnswer[] }>(
    send("GET", "/v1/offers", each.person),
  );
  const id = items[0]?.id ?? "";
  const offer = await answerOf<Record<string, unknown>>(
    send("GET", `/v1/offers/${id}`, each.person),
  );
  const { name, oneLiner, productUrl, valueProps, proofPoints, pricing, version } = offer;
  const saved = await send("PUT", `/v1/offers/${id}`, each.person, {
    ...{ name, oneLiner, productUrl, valueProps, proofPoints, pricing, version },
    goal,
  });
  expect(saved.status, await saved.clone().text()).toBe(200);
  await campaignOf(each.person, {
    personaId: each.personaId,
    offerId: id,
    sequenceId: await sequenceFor(each.person, undefined, ["{{ai:follow_up_1}}"]),
  });
  const { runId } = await research(each);
  return { ...each, runId };
}

describe("tasks for an offer that wants something else", () => {
  it.each([
    ["partner", false],
    ["sell", true],
  ])("CR-262 a goal of %s words research, the email's form and Review", async (goal, sells) => {
    const each = await aimedAt(goal);
    const says = (text: string | null | undefined, words: string, wanted: boolean) => {
      if (wanted) expect(text).toContain(words);
      else expect(text).not.toContain(words);
    };
    const { work: study, worker, task } = await takeWork(each.person);
    says(study.material, "Their own words about a problem are worth most.", sells);
    says(study.material, "what they make, want and welcome", !sells);
    await worker.result(task, answers(each));
    await settle(each, true);

    const { work } = await takeEmail(each.person);
    const form = JSON.stringify(work.fields);
    for (const words of ["Their problem", "causes the problem", "our other customers"])
      says(form, words, sells);
    for (const words of ["Why it matters to them", "makes it fit now", "others who said yes"])
      says(form, words, !sells);
    says(work.material, "the pain you name", sells);
    says(work.material, "another side of the same problem", sells);
    says(work.material, "another reason why it fits them", !sells);
  });

  it("CR-262 Review says whether the offer sells", async () => {
    const each = await prospect();
    const { runId } = await research(each);
    await researchedAs(each, answers(each));
    await writeEmail(each.person, each);
    const item = await answerOf<{ sells: boolean }>(
      send("GET", `/v1/review/${each.contactId}?runId=${runId}`, each.person),
    );
    expect(item.sells).toBe(true);
  });
});
