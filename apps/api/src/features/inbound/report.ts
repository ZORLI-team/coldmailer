/**
 * What delivery status reports (`dsn.ts`) and complaint reports (`arf.ts`)
 * share: both are `multipart/report` messages (RFC 6522) with a part of
 * header-like fields and a copy of the email they are about.
 */
import type { Attachment, Email } from "postal-mime";
import { firstMessageId } from "./subject.ts";

export const ADDRESS = /^[^\s@<>]+@[^\s@<>]+$/u;

export function headerValue(email: Email, name: string): string | undefined {
  return email.headers.find((header) => header.key === name)?.value;
}

export function textOf(attachment: Attachment): string {
  const { content } = attachment;
  return typeof content === "string" ? content : new TextDecoder().decode(content);
}

/** RFC 822-style field groups: blank lines separate groups, folded lines continue a field. */
export function fieldGroups(text: string): Map<string, string>[] {
  const groups: Map<string, string>[] = [];
  let current = new Map<string, string>();
  let last: string | null = null;
  for (const line of text.split(/\r?\n/u)) {
    if (line.trim() === "") {
      if (current.size > 0) groups.push(current);
      current = new Map();
      last = null;
    } else if (/^\s/u.test(line) && last !== null) {
      current.set(last, `${current.get(last) ?? ""} ${line.trim()}`);
    } else {
      const colon = line.indexOf(":");
      if (colon <= 0) continue;
      last = line.slice(0, colon).trim().toLowerCase();
      current.set(last, line.slice(colon + 1).trim());
    }
  }
  if (current.size > 0) groups.push(current);
  return groups;
}

/** `rfc822; someone@example.com` to the lower-case address, or null. */
export function addressOfField(value: string | undefined): string | null {
  if (value === undefined) return null;
  const address = (value.includes(";") ? value.slice(value.indexOf(";") + 1) : value)
    .trim()
    .replace(/^<|>$/gu, "")
    .toLowerCase();
  return ADDRESS.test(address) ? address : null;
}

/** The Message-ID in the report's copy of the bounced message's headers. */
export function copiedMessageId(email: Email): string | null {
  for (const part of email.attachments) {
    if (part.mimeType !== "message/rfc822" && part.mimeType !== "text/rfc822-headers") continue;
    const [head = ""] = textOf(part).split(/\r?\n\r?\n/u);
    const unfolded = head.replace(/\r?\n[ \t]+/gu, " ");
    const match = /^message-id:(.*)$/imu.exec(unfolded);
    const id = firstMessageId(match?.[1]);
    if (id !== null) return id;
  }
  return null;
}
