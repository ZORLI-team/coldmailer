// T-047: outside discovery providers (AC-F036-3) in the Workers pool, with a
// fake Exa from @ce/testing in place of the network: none runs without the
// workspace's own key AND being turned on in the `discovery` settings; the
// key stays in the vault and is answered masked; suggestions are answered,
// never stored.
import { FAKE_EXA_KEY } from "@ce/testing/fakes/exa";
import { describe, expect, it } from "vitest";
import {
  checked,
  db,
  imported,
  member,
  provisionedWorkspace,
  send,
  useFakeExa,
  useMailboxesApi,
  type As,
} from "./fixtures/imports.ts";
import { companies } from "@ce/db";

useMailboxesApi();
const exa = useFakeExa();

const SEARCH = "/v1/discovery/exa/search";
const KEY = "/v1/discovery/exa/key";

async function turnOn(as: As, enabled: string[] = ["exa"]) {
  const current = await send("GET", "/v1/settings/discovery", as);
  const { version } = (await current.json<{ setting: { version: number } }>()).setting;
  const response = await send("PUT", "/v1/settings/discovery", as, { value: { enabled }, version });
  expect(response.status).toBe(200);
}

describe("discovery", () => {
  it("CL-SEC-01 providers need settings.read, keys settings.update and a recent sign-in, searches campaigns.launch", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const owner = member(workspaceId);
    checked.length = 0;
    expect((await send("GET", "/v1/discovery", owner)).status).toBe(200);
    expect(checked).toContain("settings.read");
    const member_ = { ...owner, deny: "settings.update" as const };
    expect((await send("PUT", KEY, member_, { key: FAKE_EXA_KEY })).status).toBe(403);
    expect((await send("DELETE", KEY, member_)).status).toBe(403);
    expect((await send("PUT", KEY, { ...owner, stale: true }, { key: FAKE_EXA_KEY })).status).toBe(
      403,
    );
    const reviewer = { ...owner, deny: "campaigns.launch" as const };
    expect((await send("POST", SEARCH, reviewer, { query: "agencies" })).status).toBe(403);
    expect(
      (await send("GET", "/v1/discovery", { ...owner, deny: "settings.read" as const })).status,
    ).toBe(403);
    expect(exa.current.requested).toEqual([]);
  });

  it("AC-F036-3 every provider is off by default, and nothing is asked of it", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const state = await send("GET", "/v1/discovery", as);
    expect(await state.json()).toEqual({
      items: [{ provider: "exa", name: "Exa", enabled: false, key: null, ready: false }],
    });
    const search = await send("POST", SEARCH, as, { query: "marketing agencies" });
    expect(search.status).toBe(409);
    expect(await search.json()).toMatchObject({ error: { code: "discovery.not_enabled" } });
    expect(exa.current.requested).toEqual([]);
  });

  it("AC-F036-3 a key alone, or being turned on alone, is not enough", async () => {
    const keyOnly = member((await provisionedWorkspace()).workspaceId);
    expect((await send("PUT", KEY, keyOnly, { key: FAKE_EXA_KEY })).status).toBe(200);
    const refused = await send("POST", SEARCH, keyOnly, { query: "agencies" });
    expect(await refused.json()).toMatchObject({
      error: { code: "discovery.not_enabled", details: { missing: "enabled" } },
    });
    const onOnly = member((await provisionedWorkspace()).workspaceId);
    await turnOn(onOnly);
    const noKey = await send("POST", SEARCH, onOnly, { query: "agencies" });
    expect(await noKey.json()).toMatchObject({
      error: { code: "discovery.not_enabled", details: { missing: "key" } },
    });
    expect(exa.current.requested).toEqual([]);
  });

  it("AC-F036-3 with the workspace's own key and turned on, a search answers suggestions and saves nothing", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    await imported(as, { source: "domains", domains: "kilnandco.example" });
    const saved = await send("PUT", KEY, as, { key: FAKE_EXA_KEY });
    const body = await saved.text();
    expect(body).not.toContain(FAKE_EXA_KEY);
    expect(JSON.parse(body)).toMatchObject({ items: [{ enabled: false, ready: false }] });
    await turnOn(as);
    const state = await (
      await send("GET", "/v1/discovery", as)
    ).json<{ items: { key: string; ready: boolean }[] }>();
    expect(state.items[0]?.ready).toBe(true);
    expect(state.items[0]?.key).toMatch(/0000$/);
    exa.current.results.push(
      { url: "https://www.kilnandco.example/", title: "Kiln and Co" },
      { url: "https://bluekettle.example/seo", title: "Blue Kettle Marketing" },
    );
    const response = await send("POST", SEARCH, as, {
      query: "agencies on monthly retainers",
      limit: 5,
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      items: [
        {
          name: "Kiln and Co",
          domain: "kilnandco.example",
          url: "https://www.kilnandco.example/",
          inWorkspace: true,
        },
        {
          name: "Blue Kettle Marketing",
          domain: "bluekettle.example",
          url: "https://bluekettle.example/seo",
          inWorkspace: false,
        },
      ],
    });
    expect(exa.current.searches).toEqual([
      { query: "agencies on monthly retainers", type: "auto", category: "company", numResults: 5 },
    ]);
    const rows = await db().forWorkspace(workspaceId).select(companies);
    expect(rows.map((row) => row.domain)).toEqual(["kilnandco.example"]);
    const picked = await imported(as, { source: "discovery", domains: "bluekettle.example" });
    expect(picked).toMatchObject({ companiesAdded: 1 });
  });

  it("AC-F036-3 a refused key and a busy provider are named; removing the key turns it off", async () => {
    const as = member((await provisionedWorkspace()).workspaceId);
    await send("PUT", KEY, as, { key: "exa-some-other-key-123456" });
    await turnOn(as);
    const refused = await send("POST", SEARCH, as, { query: "agencies" });
    expect(refused.status).toBe(422);
    const text = await refused.text();
    expect(text).toContain("discovery.key_refused");
    expect(text).not.toContain("exa-some-other-key-123456");
    await send("PUT", KEY, as, { key: FAKE_EXA_KEY });
    exa.current.failures.push("rate_limited");
    expect((await send("POST", SEARCH, as, { query: "agencies" })).status).toBe(503);
    const removed = await send("DELETE", KEY, as);
    expect(await removed.json()).toMatchObject({
      items: [{ enabled: true, key: null, ready: false }],
    });
    const requests = exa.current.requested.length;
    expect((await send("POST", SEARCH, as, { query: "agencies" })).status).toBe(409);
    expect(exa.current.requested).toHaveLength(requests);
    expect((await send("POST", "/v1/discovery/nope/search", as, { query: "x" })).status).toBe(400);
  });
});
