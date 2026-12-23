/** Reads and writes of `delivery_problems`, always through the scoped repository. */
import {
  and,
  deliveryProblems,
  eq,
  ne,
  or,
  isNull,
  type DeliveryProblem,
  type Row,
  type ScopedRepository,
} from "@ce/db";
import { domainOfAddress } from "../domains/model.ts";
import { SENDER_LIMIT_STATUS } from "./problem.ts";

interface SentMessage {
  readonly id: string;
  readonly mailboxId: string;
  readonly fromAddress: string;
}

export interface ReportedProblem {
  readonly recipientHash: string;
  readonly problem: DeliveryProblem;
  readonly status: string | null;
  readonly occurredAt: number;
}

export function problemKeyOf(messageId: string, recipientHash: string, problem: DeliveryProblem) {
  return `${messageId}:${recipientHash}:${problem}`;
}

/** Keeps the problem; the same one again changes nothing. */
export function keepProblem(
  workspace: ScopedRepository,
  message: SentMessage,
  reported: ReportedProblem,
) {
  return workspace.insert(
    deliveryProblems,
    {
      ...reported,
      key: problemKeyOf(message.id, reported.recipientHash, reported.problem),
      messageId: message.id,
      mailboxId: message.mailboxId,
      domain: domainOfAddress(message.fromAddress),
    },
    { ignoreConflicts: true },
  );
}

export async function isKept(workspace: ScopedRepository, key: string): Promise<boolean> {
  const rows: Row<typeof deliveryProblems>[] = await workspace.select(deliveryProblems, {
    where: eq(deliveryProblems.key, key),
    limit: 1,
  });
  return rows.length > 0;
}

/** How many other emails to this person soft bounced, up to `most`. */
export async function otherSoftBounces(
  workspace: ScopedRepository,
  recipientHash: string,
  messageId: string,
  most: number,
): Promise<number> {
  const rows = await workspace.select(deliveryProblems, {
    where: and(
      eq(deliveryProblems.recipientHash, recipientHash),
      eq(deliveryProblems.problem, "soft_bounced"),
      ne(deliveryProblems.messageId, messageId),
      or(isNull(deliveryProblems.status), ne(deliveryProblems.status, SENDER_LIMIT_STATUS)),
    ),
    limit: most,
  });
  return rows.length;
}
