// CR-255: research keeps what the offer's goal asks for: the exact article
// address of each person, who needs no job title when the persona says so,
// and what a goal of the workspace's own asks about the company.
import { attributeValues, contacts, eq } from "@ce/db";
import { expect, it } from "vitest";
import { CONTENT as OFFER } from "../../offers/fixtures/offers.ts";
import { takeWork } from "../fixtures/replies.ts";
import {
  answers,
  ASKING,
  research,
  settle,
  study,
  useResearchTasks,
} from "../fixtures/research.ts";
import { answerOf, db, publish, send, type As } from "../fixtures/tasks-api.ts";

useResearchTasks();

const NOBODY = { values: [], why: null };
const AUTHOR = { ...ASKING, titles: NOBODY, seniority: NOBODY, untitled: true };

const offerFor = (goal: string) => async (person: As) =>
  (await answerOf<{ id: string }>(send("POST", "/v1/offers", person, { ...OFFER, goal }), 201)).id;

async function asked(persona: object, sells: (person: As) => Promise<string>) {
  const each = await study({ ...persona }, sells);
  await research(each);
  const work = await takeWork(each.person);
  return { each, ...work };
}

const valuesFor = async (workspaceId: Parameters<ReturnType<typeof db>["forWorkspace"]>[0]) =>
  (await db().forWorkspace(workspaceId).select(attributeValues)).map(({ entityId, value }) => ({
    entityId,
    value,
  }));

it("CR-255 an author without a title is found, with the article to write to them about", async () => {
  const { each, worker, task, work } = await asked(AUTHOR, offerFor("mention"));
  const people = work.fields.find(({ name }) => name === "people");
  expect(people?.options).toContain("keep_article_url");
  expect(work.material).toContain("job title no page gives fits too");
  const article = `https://${each.domain}/blog/best-invoicing-tools`;
  publish(article, "<p>Best invoicing tools, by Dana Whitfield. dana@" + each.domain + "</p>");
  const row = { name: "Dana Whitfield", page: article, address: `dana@${each.domain}` };
  const gone = { ...row, keep_article_url: `https://${each.domain}/gone` };
  publish(gone.keep_article_url, 404);
  const send = (person: object) => [...answers(each), { name: "people", value: [person] }];
  const first = await worker.result(task, send(gone));
  expect(first.fields?.[0]?.expected).toContain("Article: a public https:// address");
  const last = await worker.result(task, send({ ...row, keep_article_url: article }));
  expect(last.code, JSON.stringify(last.fields)).toBe("task.accepted");
  await settle(each);
  const [dana] = await db()
    .forWorkspace(each.workspaceId)
    .select(contacts, { where: eq(contacts.companyId, each.companyId) });
  expect(dana).toMatchObject({ name: "Dana Whitfield", title: null });
  expect(await valuesFor(each.workspaceId)).toEqual([{ entityId: dana?.id, value: article }]);
});

it("CR-255 a goal the workspace made has its own things to keep about the company", async () => {
  const audience = {
    key: "audience_size",
    title: "Audience",
    description: "How many people follow them.",
    appliesTo: "company",
    valueType: "number",
  };
  const goal = { name: "Sponsor", sells: false, want: "them to sponsor us", lookFor: "budget" };
  const { each, worker, task, work } = await asked(ASKING, async (person) => {
    await answerOf(
      send("PUT", "/v1/goals/sponsor", person, { ...goal, wins: [], keeps: [audience] }),
    );
    return await offerFor("sponsor")(person);
  });
  expect(work.fields.find(({ name }) => name === "keep_audience_size")).toMatchObject({
    kind: "number",
    label: "Audience",
  });
  const page = {
    source_url: `https://${each.domain}/`,
    quote: "a creative studio of about 60 people",
  };
  const kept = { keep_audience_size: { value: 60, ...page } };
  const outcome = await worker.result(task, answers(each, kept));
  expect(outcome.code, JSON.stringify(outcome.fields)).toBe("task.accepted");
  await settle(each);
  expect(await valuesFor(each.workspaceId)).toEqual([{ entityId: each.companyId, value: 60 }]);
});
