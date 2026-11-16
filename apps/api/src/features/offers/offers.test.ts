// T-043: the offers API (F-033) in the Workers pool against local D1: an
// offer is shared within the workspace and versioned (AC-F033-1), each
// route behind its key (docs/permissions.md), and what the editor may send.
import { eq, resourceScopes } from "@ce/db";
import { describe, expect, it } from "vitest";
import { CONTENT, db, member, provisionedWorkspace, send, useOffers } from "./fixtures/offers.ts";

useOffers();

interface OfferAnswer {
  id: string;
  name: string;
  version: number;
  contentVersion: number;
  oneLiner: string;
  valueProps: string[];
  savedBy: string;
  usedForDrafts: boolean;
}

async function created(as: ReturnType<typeof member>, content: object = CONTENT) {
  const response = await send("POST", "/v1/offers", as, content);
  expect(response.status).toBe(201);
  return await response.json<OfferAnswer>();
}

describe("offers", () => {
  it("CL-SEC-01 reading needs resources.read; creating, editing and saving answers need offers.update", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const owner = member(workspaceId);
    const offer = await created(owner);
    const reviewer = { ...member(workspaceId), deny: "offers.update" as const };
    expect((await send("GET", "/v1/offers", reviewer)).status).toBe(200);
    expect((await send("GET", `/v1/offers/${offer.id}`, reviewer)).status).toBe(200);
    expect((await send("POST", "/v1/offers", reviewer, CONTENT)).status).toBe(403);
    const edit = { ...CONTENT, version: 1 };
    expect((await send("PUT", `/v1/offers/${offer.id}`, reviewer, edit)).status).toBe(403);
    const answer = { question: "Does it work with Xero?", answer: "Not yet." };
    expect((await send("POST", `/v1/offers/${offer.id}/answers`, reviewer, answer)).status).toBe(
      403,
    );
    const draft = { productUrl: CONTENT.productUrl };
    expect((await send("POST", "/v1/offers/draft", reviewer, draft)).status).toBe(403);
    const outsider = { ...member(workspaceId), deny: "resources.read" as const };
    expect((await send("GET", `/v1/offers/${offer.id}`, outsider)).status).toBe(403);
  });

  it("AC-F033-1 an offer is shared within the workspace: every member reads and edits it, no other workspace sees it", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const author = member(workspaceId);
    const colleague = member(workspaceId);
    const offer = await created(author);
    expect(offer).toMatchObject({ name: "InvoiceBot", version: 1, usedForDrafts: true });
    const [scope] = await db()
      .forWorkspace(workspaceId)
      .select(resourceScopes, { where: eq(resourceScopes.resourceId, offer.id) });
    expect(scope).toMatchObject({ resourceType: "offer", scope: "shared", ownerId: author.userId });

    const read = await send("GET", `/v1/offers/${offer.id}`, colleague);
    expect(await read.json()).toMatchObject({ id: offer.id, oneLiner: CONTENT.oneLiner });
    const listed = await send("GET", "/v1/offers", colleague);
    expect(await listed.json()).toEqual({
      items: [expect.objectContaining({ id: offer.id, version: 1, usedForDrafts: true })],
      next: null,
    });
    const saved = await send("PUT", `/v1/offers/${offer.id}`, colleague, {
      ...CONTENT,
      version: 1,
    });
    expect(saved.status).toBe(200);
    expect(await saved.json()).toMatchObject({ version: 2, savedBy: colleague.userId });

    const other = member((await provisionedWorkspace()).workspaceId);
    expect((await send("GET", `/v1/offers/${offer.id}`, other)).status).toBe(404);
    expect(await (await send("GET", "/v1/offers", other)).json()).toEqual({
      items: [],
      next: null,
    });
  });

  it("AC-F033-1 an edit saves a new version; earlier versions stay readable; a stale edit answers 409", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const offer = await created(as);
    const edit = (version: number, oneLiner: string) =>
      send("PUT", `/v1/offers/${offer.id}`, as, { ...CONTENT, oneLiner, version });
    const second = await edit(1, "InvoiceBot chases late invoices for agencies.");
    expect(await second.json()).toMatchObject({ version: 2, contentVersion: 2 });
    const stale = await edit(1, "Someone else's change");
    expect(stale.status).toBe(409);
    expect(await stale.json()).toMatchObject({ error: { code: "offer.version_changed" } });

    const first = await send("GET", `/v1/offers/${offer.id}?version=1`, as);
    expect(await first.json()).toMatchObject({
      version: 2,
      contentVersion: 1,
      oneLiner: CONTENT.oneLiner,
    });
    const current = await send("GET", `/v1/offers/${offer.id}`, as);
    expect(await current.json()).toMatchObject({
      contentVersion: 2,
      oneLiner: "InvoiceBot chases late invoices for agencies.",
    });
    expect((await send("GET", `/v1/offers/${offer.id}?version=3`, as)).status).toBe(404);
  });

  it("reply drafts use the workspace's first offer; later ones say they are not used", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const first = await created(as);
    const second = await created(as, { ...CONTENT, name: "InvoiceBot for studios" });
    expect(second.usedForDrafts).toBe(false);
    const page = await (
      await send("GET", "/v1/offers", as)
    ).json<{
      items: { id: string; usedForDrafts: boolean }[];
    }>();
    expect(page.items.map((item) => [item.id, item.usedForDrafts])).toEqual([
      [second.id, false],
      [first.id, true],
    ]);
  });

  it("refuses an offer it could not stand behind: no name, an address that is not a public https site, published pricing without its text", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    for (const content of [
      { ...CONTENT, name: " " },
      { ...CONTENT, productUrl: "http://invoicebot.example" },
      { ...CONTENT, productUrl: "https://localhost:8787" },
      { ...CONTENT, pricing: { text: null, published: true } },
      { ...CONTENT, valueProps: [""] },
      { ...CONTENT, extra: true },
    ])
      expect((await send("POST", "/v1/offers", as, content)).status).toBe(400);
    expect((await send("POST", "/v1/offers", as, { ...CONTENT, productUrl: null })).status).toBe(
      201,
    );
  });
});
