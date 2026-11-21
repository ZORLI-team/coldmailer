/**
 * The SMTP and IMAP adapter's sync cursor (AC-F020-2): for the inbox and
 * the Sent folder, the folder's UIDVALIDITY and the last UID read, as
 * `imap1.<inbox validity>.<inbox uid>.<sent validity>.<sent uid>` (`-.-`
 * when the account has no Sent folder). A UIDVALIDITY that changed means
 * the UIDs were renumbered, so the cursor is expired and the open outreach
 * threads are re-read. Anything this adapter did not write is expired too.
 */

export interface FolderPosition {
  readonly uidValidity: number;
  /** The last UID read; reading continues above it. */
  readonly lastUid: number;
}

export interface ImapCursor {
  readonly inbox: FolderPosition;
  readonly sent: FolderPosition | null;
}

const CURSOR = /^imap1\.(\d+)\.(\d+)\.(?:(\d+)\.(\d+)|-\.-)$/;

function part(position: FolderPosition | null): string {
  return position === null ? "-.-" : `${String(position.uidValidity)}.${String(position.lastUid)}`;
}

export function encodeCursor(cursor: ImapCursor): string {
  return `imap1.${part(cursor.inbox)}.${part(cursor.sent)}`;
}

/** The cursor, or null when it is not one of ours. */
export function decodeCursor(text: string): ImapCursor | null {
  const match = CURSOR.exec(text);
  if (!match) return null;
  const position = (validity: string | undefined, uid: string | undefined) =>
    validity === undefined || uid === undefined
      ? null
      : { uidValidity: Number(validity), lastUid: Number(uid) };
  const inbox = position(match[1], match[2]);
  if (inbox === null) return null;
  return { inbox, sent: position(match[3], match[4]) };
}
