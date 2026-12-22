// T-034: saved views (F-028) through `/v1/saved-views`: a member's own named
// inbox filters.
import { describe, expect, it } from "vitest";
import { useWebhooksApi } from "../../http/routes/webhooks/buildbase/fixtures/webhooks-api.ts";
import { team, type Team } from "./fixtures/inbox.ts";

const api = useWebhooksApi();

describe("/v1/saved-views", () => {
  it("F-028 a member saves, lists, replaces and removes their own named views", async () => {
    const t = await team(api);
    const filters = {
      view: "team",
      mailboxId: null,
      filter: "needs_reply",
      query: "from:copperleaf.example",
    };
    const saved = await t.as(t.member, "/v1/saved-views/Hot%20replies", {
      method: "PUT",
      body: JSON.stringify({ filters }),
    });
    expect(saved.status).toBe(200);
    await t.as(t.member, "/v1/saved-views/Hot%20replies", {
      method: "PUT",
      body: JSON.stringify({ filters: { ...filters, filter: "interested" } }),
    });
    const listed = async (user: Team["member"]) =>
      (
        await (
          await t.as(user, "/v1/saved-views")
        ).json<{ items: { name: string; filters: { filter: string } }[] }>()
      ).items;
    expect((await listed(t.member)).map((view) => [view.name, view.filters.filter])).toEqual([
      ["Hot replies", "interested"],
    ]);
    expect(await listed(t.colleague)).toEqual([]);
    const removed = await t.as(t.member, "/v1/saved-views/Hot%20replies", { method: "DELETE" });
    expect(await removed.json()).toEqual({ removed: true });
    expect(await listed(t.member)).toEqual([]);
  });
});
