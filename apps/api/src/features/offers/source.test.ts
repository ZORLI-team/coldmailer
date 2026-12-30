// T-043: the offer layer of reply drafts (CR-054) in the Workers pool: the
// workspace's offer at its current version and its approved answers reach
// drafting through `draftingSources`, each with an id the draft's sources
// keep, so a product claim can cite an offer fact or approved answer
// (AC-F033-3) and prices are named only when the offer publishes them.
import { READY_GOALS } from "@ce/core/goals";
import { newId, type Id } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import { checkDraft, draftingSources, type SourceRequest } from "../drafting/index.ts";
import { cleanAnswer, contextFixture } from "../drafting/fixtures/context.ts";
import { CONTENT, db, member, provisionedWorkspace, send, useOffers } from "./fixtures/offers.ts";

useOffers();

function requestIn(workspaceId: Id<"ws">): SourceRequest {
  return {
    repository: db().forWorkspace(workspaceId),
    workspaceId,
    mailboxId: newId("mbx"),
    threadId: newId("thr"),
    contactId: null,
    companyId: null,
    prospectAddress: "priya@copperleaf.example",
    questions: ["Does it work with QuickBooks Online?"],
  };
}

describe("the offer layer of reply drafts", () => {
  it("CR-222 an archived offer is not what drafts sell", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const made = async (name: string) =>
      await (await send("POST", "/v1/offers", as, { ...CONTENT, name })).json<{ id: string }>();
    const old = await made("Old offer");
    await made("New offer");
    expect((await send("POST", `/v1/offers/${old.id}/archive`, as)).status).toBe(200);
    expect(await draftingSources.load("offer", requestIn(workspaceId))).toMatchObject({
      name: "New offer",
    });
  });

  it("AC-F033-3 CR-054 drafts read the current version's facts and every approved answer, with ids under the offer's", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    expect(await draftingSources.load("offer", requestIn(workspaceId))).toBeNull();
    const created = await send("POST", "/v1/offers", as, CONTENT);
    const { id } = await created.json<{ id: string }>();
    await send("PUT", `/v1/offers/${id}`, as, {
      ...CONTENT,
      valueProps: ["Stops reminders the moment a client pays"],
      version: 1,
    });
    const answer = { question: "Does it work with QuickBooks Online?", answer: "Yes, it does." };
    await send("POST", `/v1/offers/${id}/answers`, as, answer);
    await send("POST", `/v1/offers/${id}/answers`, as, { ...answer, question: "Xero?" });
    await send("DELETE", `/v1/offers/${id}/answers/2`, as);

    const layer = await draftingSources.load("offer", requestIn(workspaceId));
    expect(layer).toEqual({
      name: "InvoiceBot",
      productUrl: CONTENT.productUrl,
      pricingPublished: false,
      aim: {
        goal: "sell",
        sells: true,
        want: READY_GOALS.sell.want,
        lookFor: READY_GOALS.sell.lookFor,
        ask: null,
        notOffered: [],
      },
      facts: [
        { id: `${id}/v2/one_liner`, kind: "one_liner", text: CONTENT.oneLiner },
        {
          id: `${id}/v2/value_prop/1`,
          kind: "value_prop",
          text: "Stops reminders the moment a client pays",
        },
        { id: `${id}/v2/proof_point/1`, kind: "proof_point", text: "[Your proof point]" },
        { id: `${id}/v2/pricing`, kind: "pricing", text: "Pricing is shared on a call." },
        { id: `${id}/answer/1`, kind: "answer", text: "Yes, it does.", question: answer.question },
      ],
    });
  });

  it("AC-F033-3 a product claim citing an approved answer passes the draft check; prices wait for published pricing", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const created = await send("POST", "/v1/offers", as, CONTENT);
    const { id } = await created.json<{ id: string }>();
    await send("POST", `/v1/offers/${id}/answers`, as, {
      question: "Does it work with QuickBooks Online?",
      answer: "Yes, it works with QuickBooks Online.",
    });
    const layer = await draftingSources.load("offer", requestIn(workspaceId));
    if (layer === null) throw new Error("no offer layer");
    const facts = layer.facts.map((fact, at) => ({ ...fact, label: `F${String(at + 1)}` }));
    const cited = facts.find((fact) => fact.kind === "answer")?.label;
    expect(cited).toBe("F6");
    const context = contextFixture({ offer: { ...layer, facts } });
    const claim = {
      text: "it works with QuickBooks Online",
      about: "product" as const,
      sources: ["F6"],
    };
    const claims = [claim];
    const body = "Hi Priya,\n\nYes, it works with QuickBooks Online.\n\nWould a short call help?";
    expect(checkDraft(cleanAnswer({ body, claims }), context)).toEqual([]);
    const priced = cleanAnswer({
      body: body.replace("Online.", "Online, for $49 a month."),
      claims,
    });
    expect(checkDraft(priced, context).map((failure) => failure.check)).toContain(
      "price_not_published",
    );
    const unbacked = cleanAnswer({ body, claims: [{ ...claim, sources: ["F9"] }] });
    expect(checkDraft(unbacked, context)).not.toEqual([]);
  });
});
