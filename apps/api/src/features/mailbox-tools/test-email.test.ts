// CR-163: a test email goes to the signed-in person and no one else, as the
// real one would read, and leaves nothing behind: no message, event, thread
// or count. It keeps the mailbox's checks, spacing and cap. And a mailbox
// is read on demand, answering its health. Against the fake mail host.
import { newId, type Id } from "@ce/core/ids";
import { suppressions } from "@ce/db";
import { describe, expect, it } from "vitest";
import type { Viewer } from "../../platform/ownership/index.ts";
import {
  clock,
  messageRows,
  provisionedWorkspace,
  sendContext,
  sendEvents,
  servers,
  smtpMailbox,
  useSend,
  type TestMailbox,
} from "../send/fixtures/send.ts";
import { setSignature } from "../send/index.ts";
import { createSequence } from "../sequences/index.ts";
import { addressHashOf } from "../suppression/index.ts";
import { syncMailboxNow } from "./sync.ts";
import { sendTestEmail, type TestEmailInput } from "./test-email.ts";

useSend();

const ME = "sam.rivera@brightside.example";

async function setUp(options: Parameters<typeof smtpMailbox>[1] = {}) {
  const { workspaceId } = await provisionedWorkspace();
  const mailbox = await smtpMailbox(workspaceId, options);
  return { mailbox, workspaceId };
}

function test(
  mailbox: TestMailbox,
  input: Partial<TestEmailInput> = {},
  options: { userId?: string; address?: string; allow?: string[] } = {},
) {
  return sendTestEmail(
    sendContext(options.allow === undefined ? {} : { recipientAllowlist: options.allow }),
    {
      workspaceId: mailbox.workspaceId,
      userId: options.userId ?? "usr_owner",
      address: options.address ?? ME,
    },
    { mailboxId: mailbox.mailboxId, ...input },
    newId("cor"),
  );
}

async function sequenceIn(workspaceId: Id<"ws">) {
  const context = sendContext();
  const { sequence } = await createSequence(
    context.runtime,
    workspaceId,
    {
      name: "Agencies",
      steps: [
        {
          delayDays: 0,
          subject: "A question for {{company}}",
          body: "Hi {{first_name}},\n\n{{ai:opener}}\n\nWorth a short call?",
        },
        { delayDays: 3, subject: null, body: "Hi {{first_name}}, did you see this?" },
      ],
    },
    "usr_owner",
  );
  return sequence.id;
}

describe("a test email", () => {
  it("CR-163 checks the mailbox: one email to the person, signed, with nothing kept or counted", async () => {
    const { mailbox, workspaceId } = await setUp();
    const { db } = sendContext().runtime;
    const owner = { mailboxId: mailbox.mailboxId, userId: null };
    await setSignature(db, workspaceId, owner, "Sam Rivera, Brightside", newId("sig"));
    const sent = await test(mailbox);
    expect(sent).toMatchObject({ to: ME, from: mailbox.address });
    expect(sent.subject).toMatch(/^\[Test\] /);
    const submissions = servers.submissions(mailbox.address);
    expect(submissions.map((each) => each.recipients)).toEqual([[ME]]);
    expect(sent.text).toContain("Sam Rivera, Brightside");
    expect(submissions[0]?.raw).not.toMatch(/List-Unsubscribe/i);
    expect(await messageRows(workspaceId)).toEqual([]);
    expect(await sendEvents(workspaceId)).toEqual([]);
  });

  it("CR-163 shows a sequence's email with sample values, and what is written per contact by name", async () => {
    const { mailbox, workspaceId } = await setUp();
    const sequenceId = await sequenceIn(workspaceId);
    const first = await test(mailbox, { sequenceId });
    expect(first.subject).toBe("[Test] A question for Sample Company");
    expect(first.text).toContain("Hi Alex,\n\n[opener: written for each contact]");
    clock.advance(60 * 60 * 1000);
    const second = await test(mailbox, { sequenceId, position: 2 });
    expect(second.subject).toBe("[Test] Re: A question for Sample Company");
    await expect(test(mailbox, { sequenceId, position: 3 })).rejects.toMatchObject({
      code: "test_email.no_step",
    });
    await expect(test(mailbox, { sequenceId, contactId: newId("ct") })).rejects.toMatchObject({
      code: "review.not_found",
    });
  });

  it("CR-163 keeps the mailbox's spacing: a second one straight away is told when to try again", async () => {
    const { mailbox } = await setUp();
    await test(mailbox);
    await expect(test(mailbox)).rejects.toMatchObject({
      code: "test_email.wait",
      details: { retryAt: expect.stringMatching(/^\d{4}-/) as string },
    });
    expect(servers.submissions(mailbox.address)).toHaveLength(1);
    // The refused one kept no slot: after the gap, one more goes.
    clock.advance(60 * 60 * 1000);
    await test(mailbox);
    expect(servers.submissions(mailbox.address)).toHaveLength(2);
  });

  it("CR-163 a failing domain, the allowlist, an opt-out, no address or another's mailbox refuse it", async () => {
    const failing = await setUp({ domainStatus: "failing" });
    await expect(test(failing.mailbox)).rejects.toMatchObject({ code: "domain.checks_failing" });
    const { mailbox, workspaceId } = await setUp();
    await expect(test(mailbox, {}, { allow: ["@staging.example"] })).rejects.toMatchObject({
      code: "send.recipient_not_allowed",
    });
    await expect(test(mailbox, {}, { address: " " })).rejects.toMatchObject({
      code: "test_email.no_address",
    });
    const elsewhere = await setUp();
    await expect(test({ ...mailbox, workspaceId: elsewhere.workspaceId })).rejects.toMatchObject({
      code: "resource.not_found",
    });
    const gone = `gone-${crypto.randomUUID()}@brightside.example`;
    const { db } = sendContext().runtime;
    await db.batch([
      db.forInstance().insert(suppressions, {
        addressHash: await addressHashOf(gone),
        reason: "unsubscribed",
        sourceWorkspaceId: workspaceId,
        suppressedAt: clock.now(),
      }),
    ]);
    await expect(test(mailbox, {}, { address: gone })).rejects.toMatchObject({
      code: "suppression.suppressed",
    });
    expect(servers.submissions(mailbox.address)).toEqual([]);
  });
});

describe("reading a mailbox now", () => {
  const viewer = (workspaceId: Id<"ws">, userId = "usr_owner"): Viewer => ({
    workspaceId,
    userId,
    isAdmin: false,
    adminsReadPrivateContent: false,
  });

  it("CR-163 reads it at once and answers its health; an unknown one is a 404", async () => {
    const { mailbox, workspaceId } = await setUp();
    clock.advance(1000);
    const read = () =>
      syncMailboxNow(sendContext(), viewer(workspaceId), mailbox.mailboxId, newId("cor"));
    const health = await read();
    expect(health).toMatchObject({ id: mailbox.mailboxId, status: "connected" });
    expect(health.reading).toEqual({
      lastReadAt: clock.now(),
      failingSince: null,
      errorCode: null,
    });
    clock.advance(1000);
    expect((await read()).reading.lastReadAt).toBe(clock.now());
    await expect(
      syncMailboxNow(sendContext(), viewer(workspaceId), newId("mbx"), newId("cor")),
    ).rejects.toMatchObject({ code: "resource.not_found" });
  });
});
