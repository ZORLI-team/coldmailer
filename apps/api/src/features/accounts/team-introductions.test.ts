// CR-130: a reply that names someone on our own team ("loop in Priya",
// when Priya is the workspace member who wrote to them) introduces no one
// at the company, so the name is never kept as pending. The team's names
// are the workspace's members as BuildBase lists them (CR-128's source),
// read only when a name matches no contact; when they cannot be read the
// name is kept as before. Against local D1 and R2 and the fake mail
// servers; fake values only.
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { accountIntroductions } from "@ce/db";
import { afterEach, describe, expect, it } from "vitest";
import {
  connectedSmtp,
  db,
  provisionedWorkspace,
  replyFrom,
  settle,
  useAccounts,
  writeTo,
} from "./fixtures/accounts.ts";
import { namesTeammate } from "./introductions.ts";
import { setTeamNames, type TeamNames } from "./teammates.ts";

useAccounts();

const TEAM = ["Priya Raman", "Tom Becker"];
let previous: TeamNames | undefined;
let reads = 0;

function teamIs(names: readonly string[] | Error) {
  reads = 0;
  const before = setTeamNames(() => {
    reads += 1;
    return names instanceof Error ? Promise.reject(names) : Promise.resolve(names);
  });
  previous ??= before;
}

afterEach(() => {
  if (previous !== undefined) setTeamNames(previous);
  previous = undefined;
});

async function replyNaming(text: string) {
  const { workspaceId } = await provisionedWorkspace();
  const mailbox = await connectedSmtp(workspaceId);
  const domain = `acme-${crypto.randomUUID().slice(0, 8)}.example`;
  const raj = { name: "Raj Patel", address: `raj@${domain}` };
  const sent = await writeTo(mailbox, raj, "Hi Raj,\n\nWorth a short call?");
  await replyFrom(mailbox, sent, raj, text);
  await settle(workspaceId);
  const kept = await db().forWorkspace(workspaceId).select(accountIntroductions);
  return kept.map((row) => row.name).sort();
}

describe("our own team is never a pending introduction", () => {
  it("CR-130 a full name matches a member's full name, a first name alone any member's first name", () => {
    expect(namesTeammate("priya raman", TEAM)).toBe(true);
    expect(namesTeammate("priya", TEAM)).toBe(true);
    expect(namesTeammate("tom", [" TOM  becker "])).toBe(true);
    expect(namesTeammate("priya patel", TEAM)).toBe(false);
    expect(namesTeammate("raman", TEAM)).toBe(false);
    expect(namesTeammate("james", TEAM)).toBe(false);
    expect(namesTeammate("james", [])).toBe(false);
  });

  it("CR-130 a reply naming a member of the workspace keeps no pending introduction, and keeps a colleague", async () => {
    teamIs(TEAM);
    expect(await replyNaming("Loop in Priya again, and talk to James, our CFO.")).toEqual([
      "James",
    ]);
    expect(await replyNaming("Please contact Priya Raman again next week.")).toEqual([]);
    expect(reads).toBeGreaterThan(0);
  });

  it("CR-130 BuildBase is not read when no name needs keeping", async () => {
    teamIs(TEAM);
    expect(await replyNaming("Thanks, that works for us.")).toEqual([]);
    expect(reads).toBe(0);
  });

  it("CR-130 when the team cannot be read, the name is kept as before", async () => {
    teamIs(new AppError(CORE_ERRORS.unavailable));
    expect(await replyNaming("Please loop in Priya.")).toEqual(["Priya"]);
  });
});
