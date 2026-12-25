// CR-189: an agent sends everything useful it found about a company in one table: each row is looked up on its
// page, a wrong row is named, and the facts reach whoever writes the first email.
import { describe, expect, it } from "vitest";
import { researchOf, web } from "../../../workflows/research/fixtures/research.ts";
import { prospect } from "../fixtures/first-emails.ts";
import { answers, research, researchedAs, study, useResearchTasks } from "../fixtures/research.ts";
import { takeWork } from "../fixtures/replies.ts";
import { clock, publish } from "../fixtures/tasks-api.ts";

useResearchTasks();

/** Ten days before the tests' clock. */
const lately = () => new Date(clock.now() - 864_000_000).toISOString().slice(0, 10);

const row = (domain: string, over: Record<string, string | null> = {}) => ({
  fact: "They look for someone to keep their books",
  topic: "what_changed",
  status: "seen",
  date: lately(),
  page: `https://${domain}/careers`,
  quote: "You will chase invoices and keep our books tidy",
  ...over,
});
const wrong = { quote: "We never chase an invoice" };
const guess = {
  fact: "The founders still do the billing",
  topic: "how_they_work",
  status: "guessed",
  date: null,
  page: null,
  quote: null,
};
/** The careers page as it is when Zorli looks again. */
const careers = (domain: string) => {
  publish(`https://${domain}/careers`, "<p>You will chase invoices and keep our books tidy.</p>");
};
const findings = (...value: Record<string, string | null>[]) => ({ name: "findings", value });

describe("the facts of a research result", () => {
  it("CR-189 are asked for with a way to work, whatever the workspace made of the type", async () => {
    const each = await study();
    await research(each);
    const { work } = await takeWork(each.person);
    const field = work.fields.find(({ name }) => name === "findings");
    expect(field).toMatchObject({ kind: "table", required: false });
    expect(work.material).toContain("How to research, for a first email");
  });

  it("CR-189 names every wrong row at once, and takes the rows once they are right", async () => {
    const each = await study();
    careers(each.domain);
    await research(each);
    const { worker, task } = await takeWork(each.person);
    const good = row(each.domain);
    const refused = await worker.result(task, [
      ...answers(each),
      findings(
        good,
        row(each.domain, wrong),
        row(each.domain, { topic: "gossip" }),
        row(each.domain, { date: "2199" }),
      ),
    ]);
    expect(refused.fields).toMatchObject([{ name: "findings", code: "wrong_form" }]);
    expect(refused.fields?.[0]?.expected).toMatch(/Row 2: quote.*Row 3: topic.*Row 4: date/);
    const again = await worker.result(task, [findings(good, guess)]);
    expect(again.code, again.message).toBe("task.accepted");
  });

  it("CR-189 on the last try keeps the good rows and leaves out the others", async () => {
    const each = await study();
    careers(each.domain);
    await research(each);
    const { worker, task } = await takeWork(each.person);
    const sent = [...answers(each), findings(row(each.domain), row(each.domain, wrong))];
    await worker.result(task, sent);
    await worker.result(task, sent);
    const last = await worker.result(task, sent);
    expect(last.code, last.message).toBe("task.accepted");
  });

  it("CR-189 a fact from another site counts once its words are there", async () => {
    const each = await study();
    await research(each);
    const page = "https://jobs.example.com/northwind";
    publish(page, "<p>Ends the month-end rush for our studio leads</p>");
    const away = row(each.domain, { page, quote: "Ends the month-end rush", topic: "own_words" });
    await researchedAs(each, [...answers(each), findings(row(each.domain), away)]);
    const { evidence } = await researchOf(each.workspaceId, each.companyId);
    expect(evidence.filter(({ fact }) => fact !== null)).toMatchObject([
      { supports: "finding:own_words", sourceUrl: page, happenedOn: lately() },
      { supports: "finding:what_changed" },
    ]);
  });

  it("CR-189 reach the writer with their dates, guesses apart", async () => {
    const each = await prospect();
    await research(each);
    await researchedAs(each, [...answers(each), findings(row(each.domain), guess)]);
    const { work } = await takeWork(each.person);
    expect(work.material).toContain(
      ` (${lately()}; it shows: They look for someone to keep their books): You will chase`,
    );
    expect(work.material).toContain(
      "Guesses, to think with and never to state: The founders still do the billing",
    );
    const { brief } = await researchOf(each.workspaceId, each.companyId);
    expect(brief?.facts?.findings).toHaveLength(2);
  });

  it("CR-189 comes with the links nobody has read and an example of the result", async () => {
    const each = await study();
    const text = "Every client gets one invoice a month. ".repeat(20);
    web.site(each.domain, {
      pages: {
        "/": `<p>${text}</p><a href="/method">The method</a><a href="https://jobs.example.com/northwind">Jobs</a>`,
      },
    });
    await research(each);
    const { work } = await takeWork(each.person);
    expect(work.material).toContain(`https://${each.domain}/method`);
    expect(work.material).toContain("https://jobs.example.com/northwind");
    expect(work.example.map(({ name }) => name)).toEqual(work.fields.map(({ name }) => name));
    expect(work.example.find(({ name }) => name === "findings")?.value).toMatchObject([
      { fact: "<fact>", page: "<page>" },
    ]);
  });
});
