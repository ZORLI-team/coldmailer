/**
 * Where an IMAP account holds a message (CR-252): its Message-ID is looked
 * for in the Junk folder, then in the inbox, both opened read-only.
 */
import type { MailPlace } from "../contract/placement.ts";
import { examine, uidSearch, type ImapFolders } from "./imap/mailbox.ts";
import type { ImapSession } from "./imap/session.ts";
import { INBOX } from "./read.ts";

export async function imapPlaceOf(
  session: ImapSession,
  { junk }: Pick<ImapFolders, "junk">,
  messageId: string,
): Promise<MailPlace | null> {
  const holds = async (folder: string) => {
    await examine(session, folder);
    return (await uidSearch(session, ["HEADER Message-ID ", { value: messageId }])).length > 0;
  };
  if (junk !== null && (await holds(junk))) return "spam";
  return (await holds(INBOX)) ? "inbox" : null;
}
