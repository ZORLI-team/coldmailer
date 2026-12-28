// CR-250: people and addresses a tool of the agent's own found, such as
// Hunter: kept as the agent's word, after what a page shows and before a guess.
import { describe, expect, it } from "vitest";
import {
  contactSetUp,
  LITTLE_SAID,
  peopleOf,
  researched,
  useContacts,
  useResearch,
  type ContactSetUp,
} from "../fixtures/contacts.ts";

useResearch();
useContacts();

const page = (body: string) => `<html><body>${body}</body></html>`;
const card = (name: string, title: string) => `<h3>${name}</h3><p>${title}</p>`;

async function run(setUp: ContactSetUp, ...found: [name: string, title: string, local: string][]) {
  const value = found.map(([name, title, local]) => ({
    name,
    title,
    address: `${local}@${setUp.domain}`,
    tool: "Hunter",
  }));
  await researched(setUp, { ...LITTLE_SAID, people_from_tools: { value } });
  const { people, emails } = await peopleOf(setUp.workspaceId, setUp.companyId);
  return {
    people: people.map(({ name, email, foundOn }) => [name, email?.split("@")[0] ?? null, foundOn]),
    emails: emails.map((row) => [row.address.split("@")[0], row.source, row.sourceDetail]),
    reasons: emails.map(({ reason }) => reason),
  };
}

describe("people an agent's own tool found", () => {
  it("CR-250 someone no page names is added, with the tool that gave the address", async () => {
    const setUp = await contactSetUp({ team: page("<p>No one here.</p>") });
    const { people, emails, reasons } = await run(setUp, ["Priya Shah", "Founder", "ps"]);
    expect(people).toEqual([["Priya Shah", "ps", null]]);
    expect(emails).toEqual([["ps", "agent", "Hunter"]]);
    expect(reasons).toEqual(["given_by_agent"]);
  });

  it("CR-250 someone a page names without an address gets the tool's, and keeps their page", async () => {
    const setUp = await contactSetUp({ team: page(card("Priya Shah", "Founder")) });
    const { people } = await run(setUp, ["Priya Shah", "Founder", "ps"]);
    expect(people).toEqual([["Priya Shah", "ps", `https://${setUp.domain}/team`]]);
  });

  it("CR-250 an address a page shows wins over the tool's, and the tool's over a guess and backs none", async () => {
    const team = page(
      `${card("Priya Shah", "Founder")}<a href="mailto:priya.shah@DOMAIN">Mail</a>
${card("Tom Becker", "Operations Director")}${card("Lena Fischer", "Finance Manager")}`,
    );
    const setUp = await contactSetUp({ team });
    const { emails } = await run(
      setUp,
      ["Priya Shah", "Founder", "other"],
      ["Tom Becker", "Operations Director", "tom.becker"],
    );
    expect(emails).toEqual([
      ["lena.fischer", "pattern", "first.last"],
      ["priya.shah", "page", `https://${setUp.domain}/team`],
      ["tom.becker", "agent", "Hunter"],
    ]);
    // Only Priya's was seen, so Lena's stays a weak guess.
    const again = await run(setUp);
    expect(again.reasons[0]).toBe("pattern_weak");
  });
});
