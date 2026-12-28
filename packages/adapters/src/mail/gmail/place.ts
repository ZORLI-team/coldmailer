/**
 * Where Gmail put a message (CR-252), from its labels. The search names spam
 * and trash, which Gmail leaves out of a list otherwise.
 */
import type { MailPlace } from "../contract/placement.ts";
import type { GmailApi } from "./api.ts";
import { labelledSchema, messageListSchema } from "./schemas.ts";

const OTHER_TABS = [
  "CATEGORY_PROMOTIONS",
  "CATEGORY_SOCIAL",
  "CATEGORY_UPDATES",
  "CATEGORY_FORUMS",
] as const;

export function placeOfLabels(labels: readonly string[]): MailPlace {
  if (labels.includes("SPAM")) return "spam";
  if (labels.includes("TRASH") || !labels.includes("INBOX")) return "elsewhere";
  return OTHER_TABS.some((tab) => labels.includes(tab)) ? "tab" : "inbox";
}

export async function gmailPlaceOf(api: GmailApi, messageId: string): Promise<MailPlace | null> {
  const list = await api(
    {
      path: "/messages",
      query: { q: `rfc822msgid:${messageId}`, maxResults: "1", includeSpamTrash: "true" },
    },
    messageListSchema,
  );
  const id = list?.messages?.[0]?.id;
  if (id === undefined) return null;
  const message = await api(
    { path: `/messages/${encodeURIComponent(id)}`, query: { format: "minimal" } },
    labelledSchema,
  );
  return message === null ? null : placeOfLabels(message.labelIds ?? []);
}
