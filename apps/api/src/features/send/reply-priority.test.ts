// CR-049 (decided by the owner at G1, 2026-11-16): `send()` asks the
// mailbox's coordinator for a reply's slot with reply priority, so an
// approved reply leaves in the next free slot ahead of queued cold steps,
// still spaced after the last send (AC-F021-2). Local D1, R2 and the
// coordinator, with the fake SMTP and IMAP servers; no real mail host.
import { SEND_SPACING_MAX_SECONDS, SEND_SPACING_MIN_SECONDS } from "@ce/core/constants";
import { MS_PER_SECOND } from "@ce/core/time";
import { describe, expect, it } from "vitest";
import { clock } from "../../objects/mailbox-coordinator/fixtures/coordinator.ts";
import {
  coldEmail,
  provisionedWorkspace,
  sendContext,
  servers,
  smtpMailbox,
  useSend,
} from "./fixtures/send.ts";
import type { OutboundMessage, SendOutcome } from "./model.ts";
import { send } from "./send.ts";

useSend();

const MIN_GAP = SEND_SPACING_MIN_SECONDS * MS_PER_SECOND;
const MAX_GAP = SEND_SPACING_MAX_SECONDS * MS_PER_SECOND;

function retryAtOf(outcome: SendOutcome): number {
  if (outcome.outcome !== "deferred")
    throw new Error(`expected a deferral, got ${JSON.stringify(outcome)}`);
  return outcome.retryAt;
}

describe("reply priority in send() (CR-049)", () => {
  it("AC-F021-2 CR-049 an approved reply is sent in the next free slot ahead of queued cold steps, still spaced", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await smtpMailbox(workspaceId);
    const first = await send(sendContext(), coldEmail(mailbox));
    if (first.outcome !== "sent") throw new Error("expected the first email to leave");
    const sentAt = clock.now();
    const queuedB = coldEmail(mailbox);
    const queuedC = coldEmail(mailbox);
    const queuedAtB = retryAtOf(await send(sendContext(), queuedB));
    expect(retryAtOf(await send(sendContext(), queuedC))).toBeGreaterThan(queuedAtB);

    const reply: OutboundMessage = coldEmail(mailbox, {
      purpose: "reply",
      firstEmail: false,
      template: {
        kind: "inline",
        subject: "Re: Northwind supplier payments",
        body: "Tuesday works.",
      },
      thread: {
        threadId: null,
        inReplyTo: first.rfcMessageId,
        references: [first.rfcMessageId],
        providerThreadId: null,
      },
    });
    const replyAt = retryAtOf(await send(sendContext(), reply));
    expect(replyAt).toBeGreaterThanOrEqual(sentAt + MIN_GAP);
    expect(replyAt).toBeLessThanOrEqual(sentAt + MAX_GAP);

    // The queued cold steps now wait behind the reply, each still spaced.
    const movedB = retryAtOf(await send(sendContext(), queuedB));
    const movedC = retryAtOf(await send(sendContext(), queuedC));
    expect(movedB).toBeGreaterThanOrEqual(replyAt + MIN_GAP);
    expect(movedC).toBeGreaterThanOrEqual(movedB + MIN_GAP);

    clock.set(replyAt);
    expect(await send(sendContext(), reply)).toMatchObject({ outcome: "sent" });
    expect(await send(sendContext(), queuedB)).toMatchObject({ outcome: "deferred" });
    expect(servers.submissions(mailbox.address)).toHaveLength(2);
    clock.set(movedB);
    expect(await send(sendContext(), queuedB)).toMatchObject({ outcome: "sent" });
    expect(servers.submissions(mailbox.address)).toHaveLength(3);
  });

  it("AC-F021-2 CR-049 a cold step asked for after a reply still queues behind it", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await smtpMailbox(workspaceId);
    const first = await send(sendContext(), coldEmail(mailbox));
    if (first.outcome !== "sent") throw new Error("expected the first email to leave");
    const reply = coldEmail(mailbox, {
      purpose: "reply",
      firstEmail: false,
      template: { kind: "inline", subject: "Re: Northwind supplier payments", body: "Sure." },
      thread: {
        threadId: null,
        inReplyTo: first.rfcMessageId,
        references: [first.rfcMessageId],
        providerThreadId: null,
      },
    });
    const replyAt = retryAtOf(await send(sendContext(), reply));
    const coldAt = retryAtOf(await send(sendContext(), coldEmail(mailbox)));
    expect(coldAt).toBeGreaterThanOrEqual(replyAt + MIN_GAP);
  });
});
