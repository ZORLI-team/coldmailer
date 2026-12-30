// CR-255: what outreach is for is data: a workspace changes the ready-made
// goals or makes one for a use nobody planned, and an offer with it is told
// to every agent in the goal's own words.
import { OFFER_GOALS } from "@ce/core/kinds";
import { describe, expect, it } from "vitest";
import { angleContext } from "../angles/fixtures/context.ts";
import { angleMaterial, offerContext } from "../angles/index.ts";
import {
  CONTENT,
  db,
  member,
  provisionedWorkspace,
  send,
  useOffers,
  type As,
} from "../offers/fixtures/offers.ts";

useOffers();

const PODCAST = {
  name: "Podcast guest",
  sells: false,
  want: "them to invite our founder to their podcast",
  lookFor: "a podcast with guests, the topics of its last episodes and who books the guests",
  wins: [
    { key: "booked", name: "Booked an episode", check: null, checkEveryDays: null },
    {
      key: "aired",
      name: "The episode is out",
      check: "Open their episode list. It is true when an episode names our founder.",
      checkEveryDays: 14,
    },
  ],
  keeps: [
    {
      key: "episode_url",
      title: "Episode we refer to",
      description: "An episode of theirs that is close to our topic.",
      appliesTo: "company",
      valueType: "link",
    },
  ],
};

async function setUp() {
  const { workspaceId } = await provisionedWorkspace();
  return { workspaceId, as: member(workspaceId) };
}

const listed = async (as: As, query = "") =>
  (
    await (
      await send("GET", `/v1/goals${query}`, as)
    ).json<{ items: { key: string; ready: boolean }[] }>()
  ).items;

describe("goals", () => {
  it("CR-255 a workspace starts with the ready-made ones and adds its own", async () => {
    const { as } = await setUp();
    const before = await listed(as);
    expect(before.map(({ key }) => key)).toEqual([...OFFER_GOALS]);
    expect(before.every(({ ready }) => ready)).toBe(true);
    const made = await send("PUT", "/v1/goals/podcast_guest", as, PODCAST);
    expect(made.status).toBe(200);
    expect(await made.json()).toMatchObject({ key: "podcast_guest", ready: false, ...PODCAST });
    expect((await listed(as)).at(-1)).toMatchObject({ key: "podcast_guest" });
  });

  it("CR-255 a goal of its own is told to who writes, as no sale, in its own words", async () => {
    const { workspaceId, as } = await setUp();
    await send("PUT", "/v1/goals/podcast_guest", as, PODCAST);
    const offer = await send("POST", "/v1/offers", as, { ...CONTENT, goal: "podcast_guest" });
    expect(offer.status).toBe(201);
    const { id } = await offer.json<{ id: string }>();
    const read = await offerContext(db().forWorkspace(workspaceId), id);
    const material = angleMaterial(angleContext({ offer: read?.context ?? null }));
    expect(material).toContain("This is not a sales email");
    expect(material).toContain(PODCAST.want);
    // Changing the goal changes what every offer with it says.
    const want = "them to interview our founder";
    await send("PUT", "/v1/goals/podcast_guest", as, { ...PODCAST, want });
    const again = await offerContext(db().forWorkspace(workspaceId), id);
    expect(again?.context.aim?.want).toBe(want);
  });

  it("CR-255 a ready-made goal can be changed and archived; offers that have it keep it", async () => {
    const { as } = await setUp();
    const offer = await send("POST", "/v1/offers", as, { ...CONTENT, goal: "partner" });
    const { id } = await offer.json<{ id: string }>();
    expect((await send("POST", "/v1/goals/partner/archive", as)).status).toBe(200);
    expect((await listed(as)).map(({ key }) => key)).not.toContain("partner");
    expect((await listed(as, "?archived=true")).map(({ key }) => key)).toEqual(["partner"]);
    const refused = await send("POST", "/v1/offers", as, { ...CONTENT, goal: "partner" });
    expect(refused.status).toBe(422);
    const next = { ...CONTENT, goal: "partner", version: 1 };
    expect((await send("PUT", `/v1/offers/${id}`, as, next)).status).toBe(200);
    expect((await send("POST", "/v1/goals/partner/restore", as)).status).toBe(200);
    expect((await listed(as)).map(({ key }) => key)).toEqual([...OFFER_GOALS]);
  });

  it("CR-255 a goal is refused when a key is used twice, or a check has no days", async () => {
    const { as } = await setUp();
    const [booked, aired] = PODCAST.wins;
    const put = async (over: object, key = "podcast_guest") =>
      (await send("PUT", `/v1/goals/${key}`, as, { ...PODCAST, ...over })).status;
    expect(await put({ wins: [booked, booked] })).toBe(400);
    expect(await put({ wins: [{ ...aired, checkEveryDays: null }] })).toBe(400);
    expect(await put({}, "Podcast-Guest")).toBe(400);
    expect((await send("POST", "/v1/goals/nothing/archive", as)).status).toBe(404);
  });
});
