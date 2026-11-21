/**
 * Signatures (F-024): plain text kept per mailbox and per member, added
 * below the body after the usual `-- ` separator line (RFC 3676), so mail
 * apps and the inbound sync can tell the signature from the message.
 */
export const SIGNATURE_SEPARATOR = "-- ";

export function withSignature(text: string, signature: string | null): string {
  const trimmed = signature?.trim() ?? "";
  if (trimmed === "") return text;
  return `${text.replace(/\s+$/, "")}\n\n${SIGNATURE_SEPARATOR}\n${trimmed}\n`;
}

/** The part of a body above its signature separator. */
export function withoutSignature(text: string): string {
  const at = text.indexOf(`\n${SIGNATURE_SEPARATOR}\n`);
  return at < 0 ? text : text.slice(0, at);
}
