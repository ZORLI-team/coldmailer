/** The addresses a request to stop covers, for triage and for a person's own label. */
import { and, eq, messages, type ScopedRepository } from "@ce/db";

/**
 * Who a "stop" reply speaks for (CR-139): its sender, and the address the
 * thread's cold email went to, which may differ (an alias, a forwarding
 * address, a colleague answering for them).
 */
export async function whoAskedToStop(
  repository: ScopedRepository,
  reply: { threadId: string | null; fromAddress: string },
): Promise<string[]> {
  const mailed =
    reply.threadId === null
      ? []
      : await repository.select(messages, {
          where: and(
            eq(messages.threadId, reply.threadId),
            eq(messages.direction, "outbound"),
            eq(messages.purpose, "cold"),
          ),
        });
  const addresses = [reply.fromAddress, ...mailed.flatMap((message) => message.addresses.to)];
  return [...new Set(addresses.map((address) => address.trim().toLowerCase()))];
}
