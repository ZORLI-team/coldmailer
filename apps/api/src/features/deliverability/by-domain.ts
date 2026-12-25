/**
 * How each sending domain's email was received over the last
 * DOMAIN_DELIVERY_WINDOW_DAYS (CR-169): what its mailboxes sent (removed ones
 * included, as their mail still shaped the domain's reputation), and how much
 * of it bounced, was refused, soft bounced or was reported as spam. The spam
 * reports are only those a provider sent; Gmail sends none, so they are a
 * count and never a spam rate.
 */
import { DOMAIN_DELIVERY_WINDOW_DAYS, MAILBOXES_MAX } from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import { MS_PER_DAY } from "@ce/core/time";
import {
  and,
  countAll,
  countDistinct,
  deliveryProblems,
  eq,
  gte,
  inJsonList,
  mailboxes,
  messages,
  type Database,
  type DeliveryProblem,
} from "@ce/db";
import { domainOfAddress } from "../domains/model.ts";

export interface DomainDelivery {
  windowDays: number;
  sent: number;
  bounced: number;
  refused: number;
  softBounced: number;
  complained: number;
}

const FIELD: Readonly<
  Record<DeliveryProblem, "bounced" | "refused" | "softBounced" | "complained">
> = Object.freeze({
  bounced: "bounced",
  refused: "refused",
  soft_bounced: "softBounced",
  complained: "complained",
});

export function noDelivery(): DomainDelivery {
  return {
    windowDays: DOMAIN_DELIVERY_WINDOW_DAYS,
    sent: 0,
    bounced: 0,
    refused: 0,
    softBounced: 0,
    complained: 0,
  };
}

export async function deliveryByDomain(
  db: Database,
  workspaceId: Id<"ws">,
  now: number,
): Promise<Map<string, DomainDelivery>> {
  const workspace = db.forWorkspace(workspaceId);
  const from = now - DOMAIN_DELIVERY_WINDOW_DAYS * MS_PER_DAY;
  const boxes = await workspace.select(mailboxes, { limit: MAILBOXES_MAX });
  const domainOf = new Map(boxes.map((box) => [box.id, domainOfAddress(box.address)]));
  const [sent, problems] = await Promise.all([
    workspace.aggregate(
      messages,
      { mailboxId: messages.mailboxId, count: countAll },
      {
        where: and(
          // Named, so the count uses messages_workspace_mailbox_created.
          inJsonList(messages.mailboxId, [...domainOf.keys()]),
          eq(messages.direction, "outbound"),
          eq(messages.status, "sent"),
          gte(messages.createdAt, from),
        ),
        groupBy: [messages.mailboxId],
      },
    ),
    workspace.aggregate(
      deliveryProblems,
      {
        domain: deliveryProblems.domain,
        problem: deliveryProblems.problem,
        // A message counts once, however many of its recipients had the problem.
        count: countDistinct(deliveryProblems.messageId),
      },
      {
        where: gte(deliveryProblems.occurredAt, from),
        groupBy: [deliveryProblems.domain, deliveryProblems.problem],
      },
    ),
  ]);
  const byDomain = new Map<string, DomainDelivery>();
  const of = (domain: string) => {
    const known = byDomain.get(domain) ?? noDelivery();
    byDomain.set(domain, known);
    return known;
  };
  for (const row of sent) {
    const domain = domainOf.get(row.mailboxId);
    if (domain !== undefined) of(domain).sent += row.count;
  }
  for (const row of problems) of(row.domain)[FIELD[row.problem]] = row.count;
  return byDomain;
}
