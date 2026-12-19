// CR-139: an angle is written for what the campaign that would receive it
// sells, so the first email and the campaign's replies pitch the same offer.
import { newId } from "@ce/core/ids";
import { campaigns, sequences } from "@ce/db";
import { describe, expect, it } from "vitest";
import { member } from "../fit/fixtures/fit.ts";
import {
  ANGLE_PROMPT,
  angleExtraction,
  anglesOf,
  angleSetUp,
  cleanAngle,
  db,
  FIT_PROMPT,
  fitAnswer,
  offerIn,
  researched,
  server,
  useContacts,
  useResearch,
} from "./fixtures/angles.ts";

useResearch();
useContacts();

describe("the offer an angle sells", () => {
  it("CR-139 is the offer of the campaign that targets the persona, not only the persona's", async () => {
    const setUp = await angleSetUp();
    const campaignOffer = await offerIn(member(setUp.workspaceId));
    const database = db();
    const workspace = database.forWorkspace(setUp.workspaceId);
    const sequenceId = newId("seq");
    await database.batch([
      workspace.insert(sequences, {
        id: sequenceId,
        name: "Payments",
        version: 1,
        createdBy: "usr_owner",
        updatedBy: "usr_owner",
      }),
      workspace.insert(campaigns, {
        id: newId("cmp"),
        name: "Agencies",
        offerId: campaignOffer,
        personaId: setUp.persona.id,
        personaVersion: setUp.persona.version,
        sequenceId,
        subjects: [],
        status: "active",
        createdBy: "usr_owner",
        updatedBy: "usr_owner",
      }),
    ]);
    server.reply({ content: angleExtraction() });
    server.reply({ match: FIT_PROMPT, content: fitAnswer(82) });
    server.reply({ match: ANGLE_PROMPT, content: cleanAngle() });
    await researched(setUp);
    const { rows } = await anglesOf(setUp);
    expect(rows.map((row) => row.offerId)).toEqual([campaignOffer]);
    expect(campaignOffer).not.toBe(setUp.offerId);
  });
});
