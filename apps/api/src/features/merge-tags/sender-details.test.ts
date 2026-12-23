// CR-164: a mailbox's sender details, the values of its {{sender_...}} tags:
// saved by the person who connected it or an Owner or Admin, and read by
// whoever may send from it.
import { describe, expect, it } from "vitest";
import {
  mailboxFor,
  member,
  provisionedWorkspace,
  send,
  useReview as useMailboxes,
  type As,
} from "../review/fixtures/review.ts";

useMailboxes();

const DETAILS = {
  name: "Sam Rivera",
  title: "Founder",
  phone: "+44 20 7946 0000",
  bookingLink: "https://cal.example/sam",
  tags: [{ name: "pronouns", value: "they/them" }],
};
const BLANK = { name: "", title: "", phone: "", bookingLink: "", tags: [] };

async function team() {
  const { workspaceId } = await provisionedWorkspace();
  const owner: As = { ...member(workspaceId), deny: "ownership.manage" };
  const other: As = { ...member(workspaceId), deny: "ownership.manage" };
  return { workspaceId, owner, other };
}
const save = (as: As, mailboxId: string, details: object = DETAILS) =>
  send("PUT", `/v1/mailboxes/${mailboxId}/sender-details`, as, details);
async function list(as: As) {
  const response = await send("GET", "/v1/mailboxes/sender-details", as);
  expect(response.status).toBe(200);
  return (await response.json<{ items: object[] }>()).items;
}

describe("sender details", () => {
  it("CR-164 are blank until saved, and a save replaces them all", async () => {
    const { owner } = await team();
    const mailboxId = await mailboxFor(owner);
    expect(await list(owner)).toEqual([
      expect.objectContaining({ mailboxId, ...BLANK, editable: true }),
    ]);
    const saved = await save(owner, mailboxId);
    expect(saved.status).toBe(200);
    expect(await saved.json()).toEqual({ mailboxId, ...DETAILS });
    await save(owner, mailboxId, { ...BLANK, title: "CEO" });
    expect(await list(owner)).toEqual([
      expect.objectContaining({ mailboxId, ...BLANK, title: "CEO" }),
    ]);
  });

  it("CR-164 a shared mailbox's are its connector's or an Admin's to change; a private one is not shown", async () => {
    const { owner, other } = await team();
    const shared = await mailboxFor(owner);
    const personal = await mailboxFor(owner, "personal");
    await save(owner, shared);
    expect(await list(other)).toEqual([
      expect.objectContaining({ mailboxId: shared, title: "Founder", editable: false }),
    ]);
    const refused = await save(other, shared);
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({ error: { code: "sender_details.not_allowed" } });
    expect((await save(other, personal)).status).toBe(404);
    expect((await save(member(owner.workspaceId), shared)).status).toBe(200);
    expect((await save({ ...owner, deny: "mailboxes.connect" }, shared)).status).toBe(403);
  });

  it("CR-164 refuses more than one line, a link that is not a web address, and tag names twice or built in", async () => {
    const { owner } = await team();
    const mailboxId = await mailboxFor(owner);
    const refused = async (change: object) =>
      (await save(owner, mailboxId, { ...DETAILS, ...change })).status;
    expect(await refused({ title: "Founder\nBcc: x" })).toBe(400);
    expect(await refused({ bookingLink: "javascript:alert(1)" })).toBe(400);
    expect(await refused({ tags: [{ name: "title", value: "x" }] })).toBe(400);
    expect(await refused({ tags: [DETAILS.tags[0], DETAILS.tags[0]] })).toBe(400);
    expect(await refused({ tags: [{ name: "Not a tag", value: "x" }] })).toBe(400);
  });
});
