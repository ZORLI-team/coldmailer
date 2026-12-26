/** Whether a prospect answered (CR-185): any reply counts but an absence notice, an automatic reply or a bounce. */
import {
  and,
  eq,
  gt,
  inArray,
  inJsonList,
  messages,
  threads,
  triageResults,
  type ScopedRepository,
} from "@ce/db";
import { isQuiet } from "../../drafting/owed.ts";

export async function answeredSince(
  { repository }: { repository: ScopedRepository },
  contactId: string | null,
  since: number,
): Promise<boolean> {
  if (contactId === null) return false;
  const inThread = eq(threads.contactId, contactId);
  const rows = await repository.select(messages, {
    where: and(
      eq(messages.direction, "inbound"),
      gt(messages.createdAt, since),
      inArray(messages.threadId, repository.values(threads, threads.id, inThread)),
    ),
  });
  if (rows.length === 0) return false;
  const labels = await repository.select(triageResults, {
    where: inJsonList(
      triageResults.messageId,
      rows.map(({ id }) => id),
    ),
  });
  const quiet = new Set(labels.filter(isQuiet).map(({ messageId }) => messageId));
  return rows.some(({ id }) => !quiet.has(id));
}
