// CR-180: an agent tries, defines, changes and removes the workspace's own
// site signals with one grouped tool, and filters companies by one, as the
// person who granted it. Against the fake BuildBase; fake values only.
import { MCP_TOOLS_MAX } from "@ce/core/constants";
import { describe, expect, it } from "vitest";
import { createApp } from "../../http/app.ts";
import { registeredRoutes } from "../../http/registry.ts";
import { useWebhooksApi } from "../../http/routes/webhooks/buildbase/fixtures/webhooks-api.ts";
import { answered, outreachTeam } from "../fixtures/outreach.ts";
import { OUTREACH_TOOLS, routeToolsOf } from "./index.ts";

const api = useWebhooksApi();

describe("own site signals over MCP", () => {
  it("CR-180 one tool, marked destructive as removing cannot be undone, within MCP_TOOLS_MAX", () => {
    const tools = routeToolsOf(registeredRoutes(createApp()));
    const mine = tools.filter((each) => each.name.includes("site_signal"));
    expect(mine.map((each) => each.name)).toEqual(["manage_site_signals"]);
    expect(mine[0]?.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: true });
    expect([...OUTREACH_TOOLS, ...tools].length).toBeLessThanOrEqual(MCP_TOOLS_MAX);
  });

  it("CR-180 an agent tries, defines, uses, changes, checks and removes a signal", async () => {
    const t = await outreachTeam(api);
    const signals = (args: Record<string, unknown>) =>
      answered(api, t.ownerToken, "manage_site_signals", args);
    const words = ["dental implants"];
    expect(await signals({ action: "try", body: { words } })).toMatchObject({ checked: 0 });
    const made = await signals({ action: "create", body: { name: "Offers implants", words } });
    expect(made).toMatchObject({ name: "Offers implants", version: 1, inFirstEmails: false });
    const signalId = made["id"];
    expect(await signals({ action: "list" })).toMatchObject({ items: [{ id: signalId }] });
    expect(await answered(api, t.ownerToken, "list_companies", { signal: signalId })).toMatchObject(
      { items: [] },
    );
    expect(
      await signals({ action: "update", signalId, body: { words: ["whitening"] } }),
    ).toMatchObject({ version: 2 });
    expect(await signals({ action: "check", signalId, body: {} })).toMatchObject({ next: null });
    await signals({ action: "archive", signalId });
    expect(await signals({ action: "list" })).toMatchObject({ items: [] });
  });
});
