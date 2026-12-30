// CR-254: the agent that researches a company is told what is offered, what is
// wanted from the people there and what is not offered, so it looks for that.
import { describe, expect, it } from "vitest";
import { ASKING, research, study, useResearchTasks } from "../fixtures/research.ts";
import { takeWork } from "../fixtures/replies.ts";
import { send } from "../fixtures/tasks-api.ts";

useResearchTasks();

describe("research for an offer with a goal", () => {
  it("CR-254 the task says what we offer, what we want from them and what we do not offer", async () => {
    const each = await study(ASKING, async (person) => {
      const response = await send("POST", "/v1/offers", person, {
        name: "InvoiceBot",
        oneLiner: "InvoiceBot sends payment reminders.",
        productUrl: null,
        valueProps: [],
        proofPoints: [],
        pricing: { text: null, published: false },
        goal: "mention",
        ask: "Add us to your list of invoicing tools.",
        notOffered: ["We do not pay for links"],
      });
      return (await response.json<{ id: string }>()).id;
    });
    await research(each);
    const { work } = await takeWork(each.person);
    expect(work.material).toContain("- InvoiceBot sends payment reminders.");
    expect(work.material).toContain("What we want: them to mention or link to us");
    expect(work.material).toContain("Add us to your list of invoicing tools.");
    expect(work.material).toContain("- We do not pay for links");
    expect(work.material).toContain("Look for: the exact article or page");
    expect(work.material).toContain("Why it matters to them:");
  });
});
