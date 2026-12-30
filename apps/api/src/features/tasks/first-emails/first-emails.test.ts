// CR-185: the first emails of a company that fits are written by the
// workspace's agents, with no model of the product's: one task for each
// person, checked, then waiting in Review.
import { MAX_CONTACTS_PER_COMPANY } from "@ce/core/constants";
import { MS_PER_MINUTE } from "@ce/core/time";
import { describe, expect, it } from "vitest";
import { campaignOf } from "../../campaigns/fixtures/campaigns.ts";
import { sequenceFor } from "../../review/fixtures/review.ts";
import { researchOf } from "../../../workflows/research/fixtures/research.ts";
import {
  addPerson,
  anglesIn,
  emailTasks,
  prospect,
  toWriteTo,
  written,
} from "../fixtures/first-emails.ts";
import { offerIn } from "../../angles/fixtures/angles.ts";
import {
  answers,
  ASKING,
  research,
  researchedAs,
  settle,
  study,
  useResearchTasks,
} from "../fixtures/research.ts";
import { takeWork } from "../fixtures/replies.ts";
import { answerOf, clock, decide, refusedWith, send, switchOff } from "../fixtures/tasks-api.ts";

useResearchTasks();

type Prospect = Awaited<ReturnType<typeof toWriteTo>>;

const review = (each: Prospect, action: string, body: Record<string, unknown> = {}) =>
  send("POST", `/v1/review/${each.contactId}/${action}`, each.person, {
    runId: each.runId,
    ...body,
  });

describe("a first email an agent writes", () => {
  it("CR-185 becomes one task for the person, with the rules and what research found", async () => {
    const each = await toWriteTo();
    await settle(each, true);
    const [row, ...others] = await emailTasks(each);
    expect(others).toEqual([]);
    expect(row).toMatchObject({
      status: "open",
      title: "Write to Daniel Okafor at Northwind Studio",
      contactId: each.contactId,
      companyId: each.companyId,
      runId: each.runId,
    });
    const { work } = await takeWork(each.person);
    expect(work.type).toBe("Write a first email");
    expect(work.material).toContain("Every statement about the company or the person must rest on");
    expect(work.material).toContain("Now hiring: Billing Coordinator.");
    expect(work.material).toContain("InvoiceBot");
    expect(work.material).toContain("Operations Director");
  });

  it("CR-186 shows how the campaign that sends it words the email around the agent's texts", async () => {
    const each = await toWriteTo();
    await settle(each, true);
    const body = "Hi {{first_name}},\n\n{{ai:opener}}\n\nWorth a look next week?";
    await campaignOf(each.person, {
      personaId: each.personaId,
      sequenceId: await sequenceFor(each.person, body),
      subjects: ["Late invoices at {{company}}"],
    });
    const { work } = await takeWork(each.person);
    expect(work.material).toContain(
      'The campaign "Agency finance leads" puts your texts into this email.',
    );
    expect(work.material).toContain(`Subject: Late invoices at {{company}}\n${body}`);
  });

  it("CR-185 its checked result waits in Review with its sources", async () => {
    const each = await toWriteTo();
    const outcome = await researchedAs(each, written());
    expect(outcome.code, outcome.message).toBe("task.accepted");
    await settle(each, true);
    const [angle, ...others] = await anglesIn(each.workspaceId);
    expect(others).toEqual([]);
    expect(angle).toMatchObject({
      status: "ready",
      reason: null,
      contactId: each.contactId,
      provider: "agent",
      promptVersion: "write_first_email.v1",
      claims: [{ about: "prospect", sources: [{ quote: "Billing Coordinator" }] }],
    });
    const queue = await answerOf<{ items: { contactId: string }[] }>(
      send("GET", "/v1/review", each.person),
    );
    expect(queue.items.map(({ contactId }) => contactId)).toEqual([each.contactId]);
    const { events } = await researchOf(each.workspaceId, each.companyId);
    expect(events.filter(({ type }) => type === "research.completed")).toHaveLength(1);
  });

  it("CR-185 what breaks a rule is refused with the field to put right", async () => {
    const each = await toWriteTo();
    const { worker, task } = await takeWork(each.person);
    const refused = await worker.result(
      task,
      written({
        ask: "Tell me when you have time.",
        bridge: "We save teams 37 hours a month.",
        facts: [
          {
            claim: "you are hiring a Billing Coordinator",
            about: "prospect",
            label: "E5",
            quote: "Billing Manager",
          },
        ],
      }),
    );
    expect(refused.code).toBe("task.result_needs_fixing");
    expect(refused.fields?.map(({ name, code }) => [name, code]).toSorted()).toEqual([
      ["ask", "breaks_rule"],
      ["bridge", "breaks_rule"],
      ["facts", "breaks_rule"],
    ]);
    expect(await anglesIn(each.workspaceId)).toEqual([]);
    const again = await worker.result(task, written());
    expect(again.code, again.message).toBe("task.accepted");
  });

  it("CR-185 a slot left in the text and words past the limit are refused at once", async () => {
    const each = await toWriteTo();
    const { worker, task } = await takeWork(each.person);
    const slot = await worker.result(task, written({ opener: "Hi {{first_name}}, a word." }));
    expect(slot.fields?.map(({ name }) => name)).toEqual(["opener"]);
    const long = await worker.result(task, written({ bridge: `${"word ".repeat(150)}end.` }));
    expect(long.fields).toMatchObject([{ name: "bridge", code: "too_long" }]);
  });

  it("CR-185 written again, it takes the place of the first, and nobody approves it unread", async () => {
    const each = await toWriteTo();
    await researchedAs(each, written());
    const [read] = await anglesIn(each.workspaceId);
    const [task] = await emailTasks(each);
    await decide(each.person, task?.id ?? "", "reopen", "Shorter, please.");
    clock.advance(MS_PER_MINUTE);
    await researchedAs(each, written({ bridge: "Studios often lose hours to invoices." }));
    const [now, ...others] = await anglesIn(each.workspaceId);
    expect(others).toEqual([]);
    expect(now?.slots["bridge"]).toBe("Studios often lose hours to invoices.");
    await refusedWith(review(each, "approve", { writtenAt: read?.writtenAt }), 409);
  });

  it("CR-185 after a person's decision a later result changes nothing", async () => {
    const each = await toWriteTo();
    await researchedAs(each, written());
    const [task] = await emailTasks(each);
    await answerOf(review(each, "reject", { reason: "wrong_person" }));
    await decide(each.person, task?.id ?? "", "reopen");
    await researchedAs(each, written({ subject: "Something else" }));
    expect((await anglesIn(each.workspaceId))[0]?.slots["subject"]).toBe("Billing at Northwind");
  });
});

describe("the thinking behind a first email", () => {
  it("CR-189 is asked for first, and Review shows it", async () => {
    const each = await toWriteTo();
    const { worker, task, work } = await takeWork(each.person);
    expect(work.fields.slice(0, 3).map(({ name }) => name)).toEqual(["reason", "doubt", "skip"]);
    const without = await worker.result(
      task,
      written().filter(({ name }) => name !== "reason"),
    );
    expect(without.fields).toMatchObject([{ name: "reason", code: "missing" }]);
    const right = await worker.result(task, [{ name: "reason", value: "something_changed" }]);
    expect(right.code, right.message).toBe("task.accepted");
    await settle(each);
    const item = await answerOf<Record<string, unknown>>(
      send("GET", `/v1/review/${each.contactId}`, each.person),
    );
    expect(item).toMatchObject({
      whyNow: "something_changed",
      doubt: "The new hire may already do this by hand.",
    });
  });

  it("CR-189 may end with no email, once the agent says why", async () => {
    const each = await toWriteTo();
    const why = "They hired for this already, so nothing is left to put right.";
    const { worker, task } = await takeWork(each.person);
    const both = await worker.result(task, [...written(), { name: "skip", value: why }]);
    expect(both.fields).toMatchObject([{ name: "skip", code: "breaks_rule" }]);
    const skipped = await worker.result(task, [{ name: "skip", value: why }]);
    expect(skipped.code, skipped.message).toBe("task.accepted");
    await settle(each);
    expect(await anglesIn(each.workspaceId)).toEqual([]);
    expect((await emailTasks(each))[0]).toMatchObject({
      status: "done",
      answers: { skip: { value: why } },
    });
    const list = await answerOf<{ items: { skipped: string | null }[] }>(
      send("GET", "/v1/tasks?group=done", each.person),
    );
    expect(list.items.map(({ skipped }) => skipped)).toContain(why);
  });

  it("CR-189 a person who disagrees opens it again and gets their email", async () => {
    const each = await toWriteTo();
    await researchedAs(each, [{ name: "skip", value: "Nothing new to write about." }]);
    const [task] = await emailTasks(each);
    await decide(each.person, task?.id ?? "", "reopen", "Write to them anyway: they hire.");
    const outcome = await researchedAs(each, written());
    expect(outcome.code, outcome.message).toBe("task.accepted");
    expect(await anglesIn(each.workspaceId)).toHaveLength(1);
  });
});

describe("which first emails are asked for", () => {
  it("CR-185 none for a company that does not fit", async () => {
    const each = await prospect();
    await research(each);
    await researchedAs(each, [
      {
        name: "rules_out_1",
        value: true,
        source_url: `https://${each.domain}/`,
        quote: "We are a creative studio",
      },
    ]);
    expect(await emailTasks(each)).toEqual([]);
  });

  it("CR-185 at most as many people of a company as the product writes to", async () => {
    const each = await prospect();
    for (let at = 0; at < MAX_CONTACTS_PER_COMPANY; at += 1)
      await addPerson(each, { name: `Person ${String(at)}`, email: null, title: "Partner" });
    await research(each);
    await researchedAs(each, answers(each));
    expect(await emailTasks(each)).toHaveLength(MAX_CONTACTS_PER_COMPANY);
  });

  it("CR-256 only for people who suit the persona, however many others came first", async () => {
    const each = await study(ASKING, offerIn);
    const names = Array.from(
      { length: MAX_CONTACTS_PER_COMPANY },
      (_, at) => `Seller ${String(at)}`,
    );
    for (const name of names) await addPerson(each, { name, email: null, title: "Sales Rep" });
    const founder = await addPerson(each, { name: "Ana Lima", email: null, title: "Team Manager" });
    const untitled = await addPerson(each, { name: "Tom Becker", email: null, title: null });
    const daniel = await addPerson(each);
    await research(each);
    await researchedAs(each, answers(each));
    const asked = (await emailTasks(each)).map(({ contactId }) => contactId);
    expect(asked.toSorted()).toEqual([founder, untitled, daniel].toSorted());
  });

  it("CR-256 a named title comes before a level of seniority, and nobody known comes last", async () => {
    const each = await study(ASKING, offerIn);
    await addPerson(each, { name: "Tom Becker", email: null, title: null });
    for (let at = 1; at < MAX_CONTACTS_PER_COMPANY; at += 1)
      await addPerson(each, { name: `Lead ${String(at)}`, email: null, title: "Team Manager" });
    const daniel = await addPerson(each);
    await research(each);
    await researchedAs(each, answers(each));
    const titles = (await emailTasks(each)).map(({ title }) => title);
    expect(titles).toHaveLength(MAX_CONTACTS_PER_COMPANY);
    expect((await emailTasks(each)).map(({ contactId }) => contactId)).toContain(daniel);
    expect(titles.join()).not.toContain("Tom Becker");
  });

  it("CR-256 none when nobody there suits the persona", async () => {
    const each = await study(ASKING, offerIn);
    await addPerson(each, { name: "Sam Seller", email: null, title: "Sales Rep" });
    await research(each);
    await researchedAs(each, answers(each));
    expect(await emailTasks(each)).toEqual([]);
  });

  it("CR-185 a company researched again ends the work its earlier run asked for", async () => {
    const each = await toWriteTo();
    const again = await research(each);
    const [first] = await emailTasks(each);
    expect(first).toMatchObject({ status: "cancelled", runId: each.runId });
    await researchedAs(each, answers(each));
    const [, second] = await emailTasks(each);
    expect(second).toMatchObject({ status: "open", runId: again.runId });
  });

  it("CR-186 with the task type switched off none is asked for", async () => {
    const each = await prospect();
    await switchOff(each.person, "write_first_email");
    await research(each);
    await researchedAs(each, answers(each));
    expect(await emailTasks(each)).toEqual([]);
  });
});
