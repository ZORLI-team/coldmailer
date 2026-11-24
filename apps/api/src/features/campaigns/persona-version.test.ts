// CR-123 (FLOW-5): a campaign keeps the persona version it was made with
// until a person moves it to a newer one; the move names a version that
// exists, and an archived campaign keeps what it was.
import { describe, expect, it } from "vitest";
import {
  campaignOf,
  CONTENT,
  send,
  sequenceFor,
  useRecordedWorkflows,
  useReview,
  waitingAngle,
} from "./fixtures/campaigns.ts";

useReview();
useRecordedWorkflows();

interface Answer {
  persona: { id: string; version: number };
}

async function campaignOnEditedPersona() {
  const setUp = await waitingAngle();
  const sequenceId = await sequenceFor(setUp.as);
  const campaign = await campaignOf(setUp.as, { personaId: setUp.persona.id, sequenceId });
  const edited = await send("PUT", `/v1/personas/${setUp.persona.id}`, setUp.as, {
    ...CONTENT,
    version: 1,
  });
  expect(edited.status).toBe(200);
  return { setUp, campaign };
}

describe("a campaign's persona version", () => {
  it("CR-123 FLOW-5 stays at the version it was made with, and moves to the current one on request", async () => {
    const { setUp, campaign } = await campaignOnEditedPersona();
    const path = `/v1/campaigns/${campaign.id}`;
    const kept = await (await send("GET", path, setUp.as)).json<Answer>();
    expect(kept.persona.version).toBe(1);
    const missing = await send("PUT", path, setUp.as, { personaVersion: 9 });
    expect(missing.status).toBe(404);
    const moved = await send("PUT", path, setUp.as, { personaVersion: 2 });
    expect(moved.status).toBe(200);
    expect((await moved.json<Answer>()).persona).toMatchObject({
      id: setUp.persona.id,
      version: 2,
    });
  });

  it("CR-123 FLOW-5 an archived campaign keeps its version, and moving needs campaigns.launch", async () => {
    const { setUp, campaign } = await campaignOnEditedPersona();
    const path = `/v1/campaigns/${campaign.id}`;
    const denied = { ...setUp.as, deny: "campaigns.launch" as const };
    expect((await send("PUT", path, denied, { personaVersion: 2 })).status).toBe(403);
    expect((await send("POST", `${path}/archive`, setUp.as)).status).toBe(200);
    const refused = await send("PUT", path, setUp.as, { personaVersion: 2 });
    expect(refused.status).toBe(409);
  });
});
