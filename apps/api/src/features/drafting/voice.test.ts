// CR-139: the workspace's reply voice reaches reply drafts: the tone guide
// and banned phrases (which the draft checker enforces) through the `voice`
// source, and the booking link through the `scheduling` source.
import { newId, type Id } from "@ce/core/ids";
import { settings } from "@ce/db";
import { describe, expect, it } from "vitest";
import "../../events/handlers/index.ts";
import { draftingSources } from "./context/sources.ts";
import { db, triagedReply, useDrafting } from "./fixtures/drafting.ts";
import { replyVoiceSection, schedulingSource, voiceSource } from "./voice.ts";

useDrafting();

function request(workspaceId: Id<"ws">) {
  return {
    repository: db().forWorkspace(workspaceId),
    workspaceId,
    mailboxId: newId("mbx"),
    threadId: newId("thr"),
    contactId: null,
    companyId: null,
    prospectAddress: "priya@copperleaf.example",
    questions: [],
  };
}

describe("the reply voice (CR-139)", () => {
  it("CR-139 is empty until set, then gives the tone, banned phrases and booking link", async () => {
    const { workspaceId } = await triagedReply();
    expect(await voiceSource(request(workspaceId))).toBeNull();
    expect(await schedulingSource(request(workspaceId))).toBeNull();
    const value = replyVoiceSection.schema.parse({
      tone: " Plain and warm. ",
      bannedPhrases: ["circle back", "circle back", "synergy"],
      bookingLink: "https://cal.example/sam",
    });
    await db()
      .forWorkspace(workspaceId)
      .insert(settings, { section: replyVoiceSection.key, value, version: 1 });
    expect(await voiceSource(request(workspaceId))).toEqual({
      tone: "Plain and warm.",
      bannedPhrases: ["circle back", "synergy"],
    });
    expect(await schedulingSource(request(workspaceId))).toEqual({
      bookingLink: "https://cal.example/sam",
    });
    // Defined where the drafting handlers load, so every reply draft reads them.
    expect(await draftingSources.load("voice", request(workspaceId))).toMatchObject({
      tone: "Plain and warm.",
    });
    expect(await draftingSources.load("scheduling", request(workspaceId))).toEqual({
      bookingLink: "https://cal.example/sam",
    });
  });

  it("CR-139 refuses a booking link that is not https, and reads blanks as none", () => {
    const parse = (bookingLink: string) =>
      replyVoiceSection.schema.safeParse({ tone: "", bannedPhrases: [], bookingLink });
    expect(parse("http://cal.example/sam").success).toBe(false);
    expect(parse("javascript:alert(1)").success).toBe(false);
    expect(parse("").data).toEqual({ tone: null, bannedPhrases: [], bookingLink: null });
  });
});
