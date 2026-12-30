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
        productUrl: "https://invoicebot.example/",
        valueProps: [],
        proofPoints: ["Used by 40 studios"],
        pricing: { text: "Secret floor price 40", published: false },
        goal: "mention",
        ask: "Add us to your list of invoicing tools.",
        inReturn: ["A free account"],
        notOffered: ["We do not pay for links"],
      });
      const { id } = await response.json<{ id: string }>();
      const saved = await send("POST", `/v1/offers/${id}/answers`, person, {
        question: "Does it work with QuickBooks?",
        answer: "Yes, with QuickBooks Online.",
      });
      expect(saved.ok).toBe(true);
      return id;
    });
    await research(each);
    const { work } = await takeWork(each.person);
    expect(work.material).toContain("- InvoiceBot sends payment reminders.");
    expect(work.material).toContain("What we want: them to mention or link to us");
    expect(work.material).toContain("Add us to your list of invoicing tools.");
    expect(work.material).toContain("- We do not pay for links");
    expect(work.material).toContain("Look for: the exact article or page");
    expect(work.material).toContain("Why it matters to them:");
    // All that is saved comes along, except a price that is not published.
    for (const words of [
      "https://invoicebot.example/",
      "- Used by 40 studios",
      "- A free account",
      "- Does it work with QuickBooks? Yes, with QuickBooks Online.",
      "Our price: not published",
    ])
      expect(work.material).toContain(words);
    expect(work.material).not.toContain("Secret floor");
  });

  it("CR-254 without an offer the task says so, so nobody guesses what is offered", async () => {
    const each = await study(ASKING);
    await research(each);
    const { work } = await takeWork(each.person);
    expect(work.material).toContain("No offer is saved for this persona");
  });
});
