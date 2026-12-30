// CR-260: a campaign can have a last day. After it nobody joins, it cannot
// launch, and another campaign for the same persona is picked instead; a
// later day, or none, opens it again.
import { MS_PER_DAY } from "@ce/core/time";
import { expect, it } from "vitest";
import {
  campaignOf,
  clock,
  FOOTER,
  launchedCampaign,
  send,
  sequenceFor,
  useRecordedWorkflows,
  useReview,
} from "./fixtures/campaigns.ts";

useReview();
useRecordedWorkflows();

const day = (inDays: number) =>
  new Date(clock.now() + inDays * MS_PER_DAY).toISOString().slice(0, 10);

type SetUp = Awaited<ReturnType<typeof launchedCampaign>>;

const change = async ({ as }: SetUp, id: string, endsOn: string | null) => {
  const response = await send("PUT", `/v1/campaigns/${id}`, as, { endsOn });
  expect(response.status).toBe(200);
  return await response.json<{ endsOn: string | null; ended: boolean; ready: boolean }>();
};

const approve = async ({ as, contactId, runId }: SetUp) => {
  const response = await send("POST", `/v1/review/${contactId}/approve`, as, {
    runId,
  });
  return { status: response.status, body: await response.json<{ error?: { code: string } }>() };
};

it("CR-260 after its last day nobody joins, and a later day opens it again", async () => {
  const setUp = await launchedCampaign();
  const { id } = setUp.campaign;
  expect(await change(setUp, id, day(1))).toMatchObject({ ended: false, ready: true });
  expect(await change(setUp, id, day(-2))).toMatchObject({
    endsOn: day(-2),
    ended: true,
    ready: false,
  });
  expect(await approve(setUp)).toMatchObject({
    status: 409,
    body: { error: { code: "campaign.ended" } },
  });
  expect(await change(setUp, id, null)).toMatchObject({ endsOn: null, ended: false });
  expect((await approve(setUp)).status).toBe(200);
});

it("CR-260 a draft does not launch after its last day, and one that goes on is picked before it", async () => {
  const setUp = await launchedCampaign();
  await change(setUp, setUp.campaign.id, day(-2));
  const next = await campaignOf(setUp.as, {
    ...{ personaId: setUp.persona.id, sequenceId: await sequenceFor(setUp.as) },
    ...{ mailboxIds: [setUp.mailboxId], footer: FOOTER },
  });
  await change(setUp, next.id, day(-2));
  const launch = () => send("POST", `/v1/campaigns/${next.id}/launch`, setUp.as);
  const refused = await launch();
  expect(refused.status).toBe(422);
  expect(await refused.json()).toMatchObject({
    error: { details: { problems: ["end_date_passed"] } },
  });
  await change(setUp, next.id, day(5));
  expect((await launch()).status).toBe(200);
  expect((await approve(setUp)).status).toBe(200);
  const { items } = await (
    await send("GET", `/v1/campaigns/${next.id}/enrollments`, setUp.as)
  ).json<{ items: unknown[] }>();
  expect(items).toHaveLength(1);
});
