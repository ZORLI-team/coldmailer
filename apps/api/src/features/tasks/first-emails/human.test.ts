// CR-188: a first email reads as one person's to another: a reason only this company gives, news that is
// new, no words every mass email has, and not the same opening each time.
import { FIRST_EMAIL_SAME_OPENING_MAX } from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import { angles, settings } from "@ce/db";
import { describe, expect, it } from "vitest";
import { angleContext, cleanAngle } from "../../angles/fixtures/context.ts";
import { labelled, type AngleContext } from "../../angles/context.ts";
import type { AngleAnswer } from "../../angles/index.ts";
import {
  addPerson,
  anglesIn,
  prospect,
  takeEmail,
  toWriteTo,
  written,
} from "../fixtures/first-emails.ts";
import { answers, research, researchedAs, settle, useResearchTasks } from "../fixtures/research.ts";
import { takeWork } from "../fixtures/replies.ts";
import { db, publish } from "../fixtures/tasks-api.ts";
import { reasonProblems } from "./human.ts";

useResearchTasks();

/** A studio's invoices, and a bakery's ovens: the same rules for both. */
const bakery: AngleContext = angleContext({
  company: { name: "Harbour Bakery", brief: "A bakery with two shops." },
  evidence: labelled("E", [
    { id: "one", text: "Our second shop opened.", url: null, title: null, happenedOn: "2024-02" },
    { id: "two", text: "We bake through the night.", url: null, title: null },
  ]).map((item) => (item.id === "one" ? { ...item, old: true } : item)),
});
const says = (label: string): AngleAnswer => ({
  ...cleanAngle(),
  whyNow: "something_changed",
  claims: [{ text: "x", about: "prospect", sources: [{ label, quote: "x" }] }],
});

describe("a reason that is this company's own", () => {
  it.each([
    ["studio", angleContext()],
    ["bakery", bakery],
  ])("CR-188 an email that says nothing of the %s is not one to it", (_name, context) => {
    const own = { ...cleanAngle(), claims: [] };
    expect(reasonProblems(own, context)).toMatchObject([{ name: "facts", code: "breaks_rule" }]);
    expect(reasonProblems(cleanAngle(), angleContext())).toEqual([]);
  });

  it("CR-188 old news is no change, though it may still be told", () => {
    expect(reasonProblems(says("E1"), bakery)).toMatchObject([{ name: "reason" }]);
    expect(reasonProblems(says("E2"), bakery)).toEqual([]);
    expect(reasonProblems({ ...says("E1"), whyNow: "seen_in_their_work" }, bakery)).toEqual([]);
  });

  it("CR-188 the writer is told which facts are old", async () => {
    const each = await prospect();
    const page = `https://${each.domain}/careers`;
    const quote = "You will chase invoices and keep our books tidy";
    publish(page, `<p>${quote}.</p>`);
    await research(each);
    const row = { fact: "They hired for billing", topic: "what_changed", status: "seen" };
    const findings = { name: "findings", value: [{ ...row, date: "2019-05", page, quote }] };
    await researchedAs(each, [...answers(each), findings]);
    const { work } = await takeWork(each.person);
    expect(work.material).toMatch(/E\d+ \(2019-05, old; it shows: They hired for billing\)/);
  });
});

describe("how it sounds", () => {
  it("CR-188 stock phrases, the workspace's own banned ones and long dashes are named, by field", async () => {
    const each = await toWriteTo();
    await db()
      .forWorkspace(each.workspaceId)
      .insert(settings, {
        section: "reply_voice",
        value: { tone: null, bannedPhrases: ["lose hours"], bookingLink: null },
        version: 1,
      });
    const { worker, task } = await takeWork(each.person);
    const sent = written({
      subject: "Quick question on billing",
      ask: "Is it worth a look \u2014 or not?",
    });
    const refused = await worker.result(task, sent);
    expect(refused.fields?.map(({ name }) => name).toSorted()).toEqual([
      "ask",
      "bridge",
      "subject",
    ]);
    expect(refused.fields?.find(({ name }) => name === "subject")?.expected).toContain(
      '"quick question"',
    );
    await worker.result(task, sent);
    // A person reads it in Review: style alone never costs a finished email.
    const last = await worker.result(task, sent);
    expect(last.code, last.message).toBe("task.accepted");
  });

  it("CR-188 the same first words are refused once enough emails have them", async () => {
    const each = await prospect();
    await addPerson(each, { name: "Mia Lund", email: null, title: "Studio Lead" });
    await research(each);
    await researchedAs(each, answers(each));
    const first = await takeEmail(each.person);
    await first.worker.result(first.task, written());
    await settle(each);
    const [angle] = await anglesIn(each.workspaceId);
    if (angle === undefined) throw new Error("no email was written");
    // The others of the last ones, to people elsewhere.
    for (let at = 1; at < FIRST_EMAIL_SAME_OPENING_MAX; at += 1)
      await db()
        .forWorkspace(each.workspaceId)
        .insert(angles, { ...angle, contactId: newId("ct") });
    const { worker, task } = await takeEmail(each.person);
    const again = await worker.result(task, written());
    expect(again.fields).toMatchObject([{ name: "opener", code: "breaks_rule" }]);
    const other = "Your job ad says you are hiring a Billing Coordinator.";
    const right = await worker.result(task, [{ name: "opener", value: other }]);
    expect(right.code, right.message).toBe("task.accepted");
  });
});
