/**
 * Sending yourself a test email (CR-163): a short check of the mailbox, or
 * one email of a sequence exactly as `compose` builds it (its slots filled,
 * the workspace's footer and the signature below it), to the signed-in
 * person's own address and no one else: the request cannot name a recipient.
 * What it says is in `test-content.ts`, how it goes in `one-email.ts`.
 */
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import type { SendContext } from "../send/index.ts";
import { mailboxFor, type Member } from "./access.ts";
import { MAILBOX_TOOL_ERRORS } from "./errors.ts";
import { sendOneEmail } from "./one-email.ts";
import { contentOf, type TestContentInput } from "./test-content.ts";

export interface TestEmailInput extends TestContentInput {
  readonly mailboxId: Id<"mbx">;
}

export interface TestEmailSent {
  readonly to: string;
  readonly from: string;
  readonly subject: string;
  readonly text: string;
}

const TEST_PREFIX = "[Test] ";

/** Sends the test to `address`, the member's own; answers what was sent. */
export async function sendTestEmail(
  context: SendContext,
  member: Member & { readonly address: string },
  input: TestEmailInput,
  correlationId: Id<"cor">,
): Promise<TestEmailSent> {
  const { mailboxId } = input;
  const address = member.address.trim();
  if (address === "") throw new AppError(MAILBOX_TOOL_ERRORS.noAddress);
  const used = await mailboxFor(context.runtime.db, member, mailboxId);
  const content = await contentOf(context, member, input, used.row.address);
  const { from, subject, text } = await sendOneEmail(
    context,
    member,
    { mailboxId, to: [address], content, subjectPrefix: TEST_PREFIX },
    correlationId,
  );
  context.logger.info("test email sent", {
    mailboxId,
    sequence: input.sequenceId !== undefined,
  });
  return { to: address, from, subject, text };
}
