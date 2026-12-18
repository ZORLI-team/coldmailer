/**
 * The Graph adapter's cursor: where each folder's delta round stands (its
 * next or delta link, plus how many items of that page were already
 * answered when a page held more than the limit), as base64url JSON with a
 * version prefix. Opaque to everyone else; a cursor that does not decode,
 * or whose links are not Graph's own, counts as expired, so a stored value
 * can never send the mailbox's token to another host.
 */
import { z } from "zod";
import { isGraphUrl } from "./api.ts";
import { bytesText, fromBase64Url, textBytes, toBase64Url } from "./base64.ts";

const PREFIX = "g1.";

const folderPosition = z.strictObject({
  link: z.string().refine(isGraphUrl),
  skip: z.number().int().nonnegative(),
});
// Junk Email and Archive (CR-139): absent in a cursor issued before they
// were read (they start from now on), null when the mailbox has no such folder.
const positionSchema = z.strictObject({
  inbox: folderPosition,
  sent: folderPosition,
  junk: folderPosition.nullable().optional(),
  archive: folderPosition.nullable().optional(),
});
export type FolderPosition = z.infer<typeof folderPosition>;
export type GraphPosition = z.infer<typeof positionSchema>;

export function encodeCursor(position: GraphPosition): string {
  return `${PREFIX}${toBase64Url(textBytes(JSON.stringify(position)))}`;
}

export function decodeCursor(cursor: string): GraphPosition | null {
  if (!cursor.startsWith(PREFIX)) return null;
  const bytes = fromBase64Url(cursor.slice(PREFIX.length));
  if (bytes === null) return null;
  try {
    const parsed = positionSchema.safeParse(JSON.parse(bytesText(bytes)));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
