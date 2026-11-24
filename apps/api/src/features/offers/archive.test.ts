// CR-123 FLOW-9: an offer no campaign uses can be archived (hidden from the
// list, still readable by id) and restored; archiving needs offers.update.
import { describe, expect, it } from "vitest";
import { CONTENT, member, provisionedWorkspace, send, useOffers } from "./fixtures/offers.ts";

useOffers();

async function listedIds(as: ReturnType<typeof member>, query = "") {
  const response = await send("GET", `/v1/offers${query}`, as);
  return (await response.json<{ items: { id: string }[] }>()).items.map((item) => item.id);
}

describe("archiving an offer", () => {
  it("CR-123 FLOW-9 hides it from the list until it is restored", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const { id } = await (await send("POST", "/v1/offers", as, CONTENT)).json<{ id: string }>();
    const reader = { ...as, deny: "offers.update" as const };
    expect((await send("POST", `/v1/offers/${id}/archive`, reader)).status).toBe(403);
    const archived = await send("POST", `/v1/offers/${id}/archive`, as);
    const state = await archived.json<{ kind: string; id: string; archivedAt: number | null }>();
    expect([state.kind, state.id]).toEqual(["offer", id]);
    expect(state.archivedAt).toBeTypeOf("number");
    expect(await listedIds(as)).not.toContain(id);
    expect(await listedIds(as, "?archived=true")).toEqual([id]);
    expect((await send("GET", `/v1/offers/${id}`, as)).status).toBe(200);
    // Archiving again changes nothing.
    expect((await send("POST", `/v1/offers/${id}/archive`, as)).status).toBe(200);
    const restored = await send("POST", `/v1/offers/${id}/restore`, as);
    expect(await restored.json()).toMatchObject({ id, archivedAt: null });
    expect(await listedIds(as)).toEqual([id]);
  });
});
