// CR-261: a file's columns fill the workspace's own attributes of the
// companies and people it adds, a value that does not fit is left out and
// said, and the lists of companies and people can be kept to a saved value.
import { IMPORT_ROWS_MAX } from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import { asc, attributeValues, companies, contacts, outboxEvents } from "@ce/db";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { eventFromRow } from "../../events/dispatcher.ts";
import { runHandler } from "../../events/run-handler.ts";
import { createEventRuntime } from "../../events/runtime.ts";
import { clock } from "../mailboxes/fixtures/mailboxes-api.ts";
import { importPartSaver } from "./background.ts";
import {
  db,
  imported,
  member,
  provisionedWorkspace,
  send,
  useMailboxesApi,
} from "./fixtures/imports.ts";

useMailboxesApi();

const CSV = [
  "Website,Email,Follower count,Posts video,Tier,Best channel",
  "loud.example,ana@loud.example,1.2M,yes,gold,Podcast",
  'calm.example,ben@calm.example,"9,500",no,Silver,Newsletter',
  "vague.example,cat@vague.example,lots,perhaps,gold,",
].join("\n");

async function setUp() {
  const { workspaceId } = await provisionedWorkspace();
  const as = member(workspaceId);
  const define = async (key: string, title: string, appliesTo: string, valueType: string) => {
    const response = await send("POST", "/v1/attributes", as, {
      key,
      title,
      description: "What it means.",
      appliesTo,
      valueType,
      ...(valueType === "choice" ? { choices: ["Gold", "Silver"] } : {}),
    });
    expect(response.status, await response.clone().text()).toBe(201);
    return (await response.json<{ id: string }>()).id;
  };
  const ids = {
    followers: await define("follower_count", "Followers", "company", "number"),
    video: await define("posts_video", "Posts video", "company", "yes_no"),
    tier: await define("tier", "Tier", "company", "choice"),
    channel: await define("best_channel", "Best channel", "contact", "text"),
  };
  const workspace = db().forWorkspace(workspaceId);
  const held = async () => {
    const rows = await workspace.select(attributeValues);
    const names = new Map<string, string>([
      ...(await workspace.select(companies)).map((row) => [row.id, row.domain] as const),
      ...(await workspace.select(contacts)).map((row) => [row.id, row.email ?? ""] as const),
      ...Object.entries(ids).map(([name, id]) => [id, name] as const),
    ]);
    return rows
      .map((row) => [names.get(row.entityId), names.get(row.attributeId), row.value])
      .toSorted((a, b) => String(a).localeCompare(String(b)));
  };
  const listed = async (path: string) => {
    const response = await send("GET", path, as);
    expect(response.status, await response.clone().text()).toBe(200);
    const { items } = await response.json<{ items: { domain?: string; email?: string }[] }>();
    return items.map((item) => item.domain ?? item.email).toSorted();
  };
  return { workspaceId, workspace, as, ids, held, listed };
}

describe("importing saved details (CR-261)", () => {
  it("CR-261 matches columns by key or title and saves what fits its type", async () => {
    const { as, ids, held } = await setUp();
    const response = await send("POST", "/v1/imports/preview", as, { source: "csv", csv: CSV });
    const misfit = (attribute: string) => ({
      row: 3,
      part: "attribute",
      reason: "value_does_not_fit",
      attribute,
    });
    const skipped = [misfit("Followers"), misfit("Posts video")];
    expect(await response.json()).toMatchObject({
      attributes: { [ids.followers]: 2, [ids.video]: 3, [ids.tier]: 4, [ids.channel]: 5 },
      companies: 3,
      contacts: 3,
      skipped,
    });
    const answer = await imported(as, { source: "csv", csv: CSV });
    expect(answer).toMatchObject({
      companiesAdded: 3,
      contactsAdded: 3,
      skipped,
      mapping: { "attribute.follower_count": "Follower count", domain: "Website" },
    });
    expect(await held()).toEqual([
      ["ana@loud.example", "channel", "Podcast"],
      ["ben@calm.example", "channel", "Newsletter"],
      ["calm.example", "followers", 9500],
      ["calm.example", "tier", "Silver"],
      ["calm.example", "video", false],
      ["loud.example", "followers", 1_200_000],
      ["loud.example", "tier", "Gold"],
      ["loud.example", "video", true],
      ["vague.example", "tier", "Gold"],
    ]);
  });

  it("CR-261 takes a chosen column, or none, and refuses one used twice or an unknown attribute", async () => {
    const { as, ids, held } = await setUp();
    const csv = "Domain,Audience\nloud.example,40";
    await imported(as, { source: "csv", csv: "Domain,Tier\nfirst.example,gold", attributes: {} });
    expect(await held()).toEqual([]);
    await imported(as, { source: "csv", csv, attributes: { [ids.followers]: 1 } });
    expect(await held()).toEqual([["loud.example", "followers", 40]]);
    for (const [attributes, code] of [
      [{ [ids.followers]: 0 }, "import.bad_mapping"],
      [{ [ids.followers]: 2 }, "import.bad_mapping"],
      [{ [newId("atr")]: 1 }, "import.unknown_attribute"],
    ] as const) {
      const response = await send("POST", "/v1/imports", as, { source: "csv", csv, attributes });
      expect(response.status).toBe(422);
      expect(await response.json()).toMatchObject({ error: { code } });
    }
  });

  it("CR-261 leaves what a known company already holds as it is", async () => {
    const { as, ids, held } = await setUp();
    await imported(as, { source: "csv", csv: "Domain,Followers\nloud.example,40" });
    const again = await imported(as, {
      source: "csv",
      csv: "Domain,Followers,Email,Best channel\nloud.example,90,ana@loud.example,Podcast",
    });
    expect(again).toMatchObject({ companiesAdded: 0, contactsAdded: 1 });
    expect(ids.followers).not.toBe("");
    expect(await held()).toEqual([
      ["ana@loud.example", "channel", "Podcast"],
      ["loud.example", "followers", 40],
    ]);
  });

  it("CR-261 keeps the values of a file imported in the background", async () => {
    const { workspaceId, workspace, as } = await setUp();
    const lines = Array.from(
      { length: IMPORT_ROWS_MAX + 1 },
      (_, at) => `channel${String(at)}.example,${String(at)},gold`,
    );
    await imported(as, {
      source: "csv",
      csv: ["Domain,Follower count,Tier", ...lines].join("\n"),
    });
    const runtime = createEventRuntime(env, { now: () => clock.now() });
    const saver = importPartSaver({
      blobs: () => Promise.resolve(env.BLOBS),
      runtime: () => Promise.resolve(runtime),
    });
    const logger = createLogger({ correlationId: newId("cor"), sink: () => undefined });
    for (const type of ["import.requested", "import.continued"]) {
      const events = await workspace.select(outboxEvents, { orderBy: [asc(outboxEvents.id)] });
      const row = events.find((each) => each.type === type);
      if (row === undefined) throw new Error(`no ${type}`);
      await runHandler(runtime, eventFromRow(row), saver, 1, logger);
    }
    const values = await db().forWorkspace(workspaceId).select(attributeValues);
    expect(values).toHaveLength(2 * (IMPORT_ROWS_MAX + 1));
  });
});

describe("filtering by saved details (CR-261)", () => {
  it("CR-261 keeps companies by value, range, or having none", async () => {
    const { as, ids, listed } = await setUp();
    await imported(as, { source: "csv", csv: CSV });
    const by = (query: string) => listed(`/v1/companies?${query}`);
    expect(await by(`attribute=${ids.followers}`)).toEqual(["calm.example", "loud.example"]);
    expect(await by(`attribute=${ids.followers}&attributeAtLeast=10000`)).toEqual(["loud.example"]);
    expect(await by(`attribute=${ids.followers}&attributeAtLeast=1&attributeAtMost=9500`)).toEqual([
      "calm.example",
    ]);
    expect(await by(`attribute=${ids.followers}&attributeValue=1.2M`)).toEqual(["loud.example"]);
    expect(await by(`attribute=${ids.video}&attributeValue=no`)).toEqual(["calm.example"]);
    expect(await by(`attribute=${ids.tier}&attributeValue=GOLD`)).toEqual([
      "loud.example",
      "vague.example",
    ]);
    expect(await by(`withoutAttribute=${ids.followers}`)).toEqual(["vague.example"]);
    expect(
      await by(`attribute=${ids.tier}&attributeValue=gold&withoutAttribute=${ids.video}`),
    ).toEqual(["vague.example"]);
  });

  it("CR-261 keeps people by text a value contains", async () => {
    const { as, ids, listed } = await setUp();
    await imported(as, { source: "csv", csv: CSV });
    const response = await send(
      "GET",
      `/v1/places?attribute=${ids.channel}&attributeValue=cast`,
      as,
    );
    expect(response.status, await response.clone().text()).toBe(200);
    expect((await response.json<{ items: unknown[] }>()).items).toHaveLength(1);
    expect(await listed(`/v1/companies?attribute=${ids.tier}`)).toHaveLength(3);
  });

  it("CR-261 refuses a value or range that does not suit the attribute", async () => {
    const { as, ids } = await setUp();
    for (const [query, status, code] of [
      [`attribute=${newId("atr")}`, 404, "attribute.not_found"],
      [`attribute=${ids.channel}`, 422, "attribute.wrong_target"],
      [`attribute=${ids.followers}&attributeValue=many`, 422, "attribute.invalid_value"],
      [`attribute=${ids.tier}&attributeAtLeast=1`, 422, "attribute.invalid_value"],
      ["attributeValue=1", 422, "attribute.invalid_value"],
    ] as const) {
      const response = await send("GET", `/v1/companies?${query}`, as);
      expect(response.status, query).toBe(status);
      expect(await response.json()).toMatchObject({ error: { code } });
    }
  });
});
