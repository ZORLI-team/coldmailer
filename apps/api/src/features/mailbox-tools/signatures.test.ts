// CR-163: saving signatures, one per mailbox and one of the member's own,
// which the send interface already picks between (F-024). The person who
// connected a mailbox changes its signature, and so may an Owner or Admin.
// Another member's private mailbox is not there at all, and blank removes.
import { SIGNATURE_MAX_CHARACTERS } from "@ce/core/constants";
import { describe, expect, it } from "vitest";
import {
  db,
  mailboxFor,
  member,
  provisionedWorkspace,
  send,
  useReview as useMailboxes,
  type As,
} from "../review/fixtures/review.ts";
import { signatureFor } from "../send/index.ts";

useMailboxes();

const PATH = "/v1/mailboxes/signatures";
interface Listed {
  mailboxId: string | null;
  address: string | null;
  text: string;
  editable: boolean;
}

async function team() {
  const { workspaceId } = await provisionedWorkspace();
  const owner: As = { ...member(workspaceId), deny: "ownership.manage" };
  const other: As = { ...member(workspaceId), deny: "ownership.manage" };
  return { workspaceId, owner, other };
}
const save = (as: As, mailboxId: string | null, text: string) =>
  send("PUT", PATH, as, { mailboxId, text });
async function list(as: As) {
  const response = await send("GET", PATH, as);
  expect(response.status).toBe(200);
  return (await response.json<{ items: Listed[] }>()).items;
}

describe("signatures", () => {
  it("CR-163 a mailbox's signature is used for it, else the member's own; blank removes it", async () => {
    const { workspaceId, owner } = await team();
    const mailboxId = await mailboxFor(owner);
    const used = () => signatureFor(db(), workspaceId, mailboxId, owner.userId);
    expect(await used()).toBeNull();
    expect((await save(owner, null, "Sam\r\nBrightside  ")).status).toBe(200);
    expect(await used()).toBe("Sam\nBrightside");
    await save(owner, mailboxId, "The Brightside team");
    expect(await used()).toBe("The Brightside team");
    expect(await list(owner)).toEqual([
      { mailboxId: null, address: null, text: "Sam\nBrightside", editable: true },
      expect.objectContaining({ mailboxId, text: "The Brightside team", editable: true }),
    ]);
    await save(owner, mailboxId, "  ");
    expect(await used()).toBe("Sam\nBrightside");
  });

  it("CR-163 a shared mailbox's is its connector's or an Admin's to change; a private one is not shown", async () => {
    const { owner, other } = await team();
    const shared = await mailboxFor(owner);
    const personal = await mailboxFor(owner, "personal");
    await save(owner, shared, "The team");
    expect(await list(other)).toEqual([
      { mailboxId: null, address: null, text: "", editable: true },
      expect.objectContaining({ mailboxId: shared, text: "The team", editable: false }),
    ]);
    const refused = await save(other, shared, "Mine now");
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({ error: { code: "signature.not_allowed" } });
    expect((await save(other, personal, "x")).status).toBe(404);
    const admin: As = member(owner.workspaceId);
    expect((await save(admin, shared, "From the admin")).status).toBe(200);
  });

  it("CR-163 takes plain text up to SIGNATURE_MAX_CHARACTERS, and needs mailboxes.connect", async () => {
    const { owner } = await team();
    expect((await save(owner, null, "x".repeat(SIGNATURE_MAX_CHARACTERS + 1))).status).toBe(400);
    expect((await save(owner, null, "a\u0000b")).status).toBe(400);
    expect((await save({ ...owner, deny: "mailboxes.connect" }, null, "Sam")).status).toBe(403);
  });
});
