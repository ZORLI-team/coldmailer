// CR-254: an offer says what it wants from people (a sale, a partnership, a
// mention, a collaboration, affiliates), what they get and what is not
// offered; an agent reads it with each task: in research, in a first email
// and in a reply. An offer that says nothing sells, as before.
import { aimLines, PLAIN_AIM } from "@ce/core/offers";
import { newId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import { ANGLE_RULES, angleMaterial, angleRules, offerContext } from "../angles/index.ts";
import { angleContext } from "../angles/fixtures/context.ts";
import { cleanAnswer, contextFixture } from "../drafting/fixtures/context.ts";
import { renderContext } from "../drafting/context/render.ts";
import { checkDraft, draftingSources } from "../drafting/index.ts";
import { CONTENT, db, member, provisionedWorkspace, send, useOffers } from "./fixtures/offers.ts";

useOffers();

const AIM = {
  goal: "affiliate",
  ask: "Recommend InvoiceBot to your readers.",
  inReturn: ["$50 for each customer you send"],
  notOffered: ["We do not pay for reviews"],
};

async function saved(content: object) {
  const { workspaceId } = await provisionedWorkspace();
  const as = member(workspaceId);
  const response = await send("POST", "/v1/offers", as, content);
  expect(response.status).toBe(201);
  const { id } = await response.json<{ id: string }>();
  const layer = await draftingSources.load("offer", {
    repository: db().forWorkspace(workspaceId),
    workspaceId,
    mailboxId: newId("mbx"),
    threadId: newId("thr"),
    contactId: null,
    companyId: null,
    prospectAddress: "priya@copperleaf.example",
    questions: [],
  });
  if (layer === null) throw new Error("no offer layer");
  const facts = layer.facts.map((fact, at) => ({ ...fact, label: `F${String(at + 1)}` }));
  return { workspaceId, as, id, offer: { ...layer, facts } };
}

describe("the goal of an offer", () => {
  it("CR-254 is a sale unless it says otherwise; a new version that leaves it out keeps it", async () => {
    const { as, id } = await saved(CONTENT);
    const path = `/v1/offers/${id}`;
    expect(await (await send("GET", path, as)).json()).toMatchObject({
      goal: "sell",
      ask: null,
      inReturn: [],
      notOffered: [],
    });
    const put = async (body: object) => await (await send("PUT", path, as, body)).json();
    expect(await put({ ...CONTENT, ...AIM, version: 1 })).toMatchObject({ version: 2, ...AIM });
    expect(await put({ ...CONTENT, version: 2 })).toMatchObject({ version: 3, ...AIM });
    const cleared = { ask: null, inReturn: [], notOffered: [] };
    expect(await put({ ...CONTENT, ...cleared, version: 3 })).toMatchObject({
      ...cleared,
      goal: "affiliate",
    });
    expect((await send("PUT", path, as, { ...CONTENT, goal: "beg", version: 4 })).status).toBe(422);
  });

  it("CR-254 a first email is told what we want and what never to promise; only what they get is a fact", async () => {
    const { workspaceId, id } = await saved({ ...CONTENT, ...AIM });
    const offer = await offerContext(db().forWorkspace(workspaceId), id);
    const material = angleMaterial(angleContext({ offer: offer?.context ?? null }));
    expect(material).toContain("This is not a sales email");
    expect(material).toContain("What we ask them to do: Recommend InvoiceBot to your readers.");
    expect(material).toMatch(/F\d+: \$50 for each customer you send/);
    expect(material).toContain("Never offer, promise or hint at any of it:\n- We do not pay for");
    expect(material).not.toMatch(/F\d+: We do not pay for reviews/);
    expect(material).not.toContain("Problems our offer solves");
  });

  it("CR-254 an offer that sells keeps the rules it had", () => {
    expect(angleRules(PLAIN_AIM)).toBe(ANGLE_RULES);
    const partner = angleRules({ sells: false, want: "a partnership with them" });
    expect(partner).toHaveLength(ANGLE_RULES.length);
    expect(partner.join(" ")).not.toContain("the problem our offer solves");
    // CR-262: nor of a pain, in the rules about signals.
    expect(partner.join(" ")).not.toContain("the pain you name");
    expect(partner.join(" ")).toContain("supports the reason you name");
    expect(angleMaterial(angleContext())).toContain("Problems our offer solves");
    expect(aimLines(PLAIN_AIM)).toEqual([]);
  });
});

describe("a reply about an offer with a goal", () => {
  it("CR-254 can say no to what is not offered, and cite it", async () => {
    const { offer } = await saved({ ...CONTENT, ...AIM });
    const context = contextFixture({ offer });
    const rendered = renderContext(context);
    expect(rendered).toContain("What we want: them to recommend us to their audience");
    expect(rendered).toMatch(/F\d+ \[not_offered\] We do not pay for reviews/);
    expect(rendered).toContain("say plainly that we do not");
    const label = offer.facts.find(({ kind }) => kind === "not_offered")?.label ?? "";
    const text = "we do not pay for reviews";
    const answer = cleanAnswer({
      body: `Hi Priya,\n\nThanks for asking, but ${text}.\n\nWould it still suit your readers?`,
      claims: [{ text, about: "product", sources: [label] }],
    });
    expect(checkDraft(answer, context)).toEqual([]);
  });

  it("CR-254 may name what they get, and no other price while pricing is not published", async () => {
    const { offer } = await saved({
      ...CONTENT,
      ...AIM,
      pricing: { text: "Plans start at $30 a month.", published: false },
    });
    const context = contextFixture({ offer });
    const label = offer.facts.find(({ kind }) => kind === "in_return")?.label ?? "";
    const checks = (says: string) =>
      checkDraft(
        cleanAnswer({
          body: `Hi Priya,\n\n${says}\n\nWould that suit you?`,
          claims: [{ text: says, about: "product", sources: [label] }],
        }),
        context,
      ).map(({ check }) => check);
    expect(checks("You get $50 for each customer you send.")).toEqual([]);
    expect(checks("You get $50 for each customer, and plans cost $30.")).toEqual([
      "price_not_published",
    ]);
  });
});
