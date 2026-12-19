/**
 * Who a reply goes to (CR-139), as a mail client's Reply All does: to the
 * Reply-To the prospect's message named, or else its sender; copied to
 * everyone else it was addressed to, so a colleague the prospect brought in
 * stays in the conversation. The mailbox itself is never copied, nor anyone
 * suppressed, so one suppressed colleague does not stop the reply, and the
 * list keeps within SEND_RECIPIENTS_MAX.
 */
import { SEND_RECIPIENTS_MAX } from "@ce/core/constants";
import type { MessageAddresses } from "@ce/db";

export interface ReplyBasis {
  readonly fromAddress: string;
  readonly addresses: MessageAddresses;
}

interface Recipient {
  readonly address: string;
  readonly name: null;
}

export interface ReplyRecipients {
  readonly to: readonly Recipient[];
  readonly cc: readonly Recipient[];
}

const asRecipient = (address: string): Recipient => ({ address, name: null });

export async function replyRecipients(
  basis: ReplyBasis,
  mailboxAddress: string | null,
  suppressed: (address: string) => Promise<boolean>,
): Promise<ReplyRecipients> {
  const lower = (list: readonly string[]) => list.map((address) => address.trim().toLowerCase());
  const replyTo = lower(basis.addresses.replyTo ?? []);
  const to = [...new Set(replyTo.length > 0 ? replyTo : lower([basis.fromAddress]))];
  const own = mailboxAddress?.toLowerCase() ?? null;
  const others = [...new Set(lower([...basis.addresses.to, ...basis.addresses.cc]))].filter(
    (address) => address !== own && !to.includes(address) && address.includes("@"),
  );
  const cc: string[] = [];
  for (const address of others) if (!(await suppressed(address))) cc.push(address);
  const room = Math.max(0, SEND_RECIPIENTS_MAX - to.length);
  return {
    to: to.slice(0, SEND_RECIPIENTS_MAX).map(asRecipient),
    cc: cc.slice(0, room).map(asRecipient),
  };
}
