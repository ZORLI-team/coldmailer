/**
 * The demo's account history for Copperleaf Digital (CR-133), so the
 * company's timeline shows what history keeps: the Quote currency first set
 * to GBP, then changed to USD (the value `attributes-rows.ts` sets), and a
 * trial length the owner told Priya and later removed. Recorded by the
 * workspace's owner, with no mailbox, so every member sees them. Rewritten
 * on every seed.
 */
import { accountHistory, eq, type ScopedQuery, type ScopedRepository } from "@ce/db";
import { MS_PER_DAY } from "@ce/core/time";

export interface DemoHistoryTargets {
  readonly companyId: string;
  readonly contactId: string;
  readonly contactAddress: string;
  readonly ownerId: string;
  /** The Quote currency attribute. */
  readonly currencyId: string;
  /** When the attributes were set (the change to USD). */
  readonly setAt: number;
}

/** The statements, and how many rows they insert. */
export function historyRows(
  workspace: ScopedRepository,
  targets: DemoHistoryTargets,
): { queries: ScopedQuery<unknown>[]; rows: number } {
  const empty = {
    companyId: targets.companyId,
    entityId: null,
    contactId: null,
    relatedContactId: null,
    toAddress: null,
    nameKey: null,
    threadId: null,
    mailboxId: null,
    detail: null,
    beforeValue: null,
    afterValue: null,
    changedBy: targets.ownerId,
  };
  const currency = {
    ...empty,
    kind: "attribute_changed" as const,
    subjectId: targets.currencyId,
    entityId: targets.companyId,
  };
  const firstSet = targets.setAt - 3 * MS_PER_DAY;
  const toldTrial = targets.setAt - MS_PER_DAY;
  const queries = [
    workspace.delete(accountHistory, eq(accountHistory.companyId, targets.companyId)),
    workspace.insert(accountHistory, [
      {
        ...currency,
        afterValue: "GBP",
        changedAt: firstSet,
        dedupeKey: "demo:currency:new",
      },
      {
        ...currency,
        beforeValue: "GBP",
        afterValue: "USD",
        changedAt: targets.setAt,
        dedupeKey: `demo:currency:from:${String(firstSet)}`,
      },
      {
        ...empty,
        kind: "commitment_removed" as const,
        subjectId: "demo-trial",
        contactId: targets.contactId,
        toAddress: targets.contactAddress,
        detail: {
          kind: "term" as const,
          text: "Your trial runs for 14 days from the day you connect a mailbox.",
          saidAt: toldTrial,
        },
        changedAt: targets.setAt + MS_PER_DAY / 2,
        dedupeKey: "demo:commitment_removed:trial",
      },
    ]),
  ];
  return { queries, rows: 3 };
}
