/**
 * A sending domain as the Mailboxes and domains screen shows it: each
 * record's result with the record to add, whether it is the workspace's
 * main domain (blocked for cold campaigns), its mailboxes against
 * MAX_MAILBOXES_PER_DOMAIN, and whether its sends are paused.
 */
import { MAX_MAILBOXES_PER_DOMAIN } from "@ce/core/constants";
import type { DomainDelivery } from "../deliverability/by-domain.ts";
import type { DomainMailbox } from "./mailboxes.ts";
import { DNS_RECORDS, type DnsRecordKind, type DomainStatus, type RecordCheck } from "./model.ts";
import { fixFor, type RecordFix } from "./records.ts";
import type { DomainRow } from "./store.ts";

export interface RecordView extends RecordCheck {
  kind: DnsRecordKind;
  fix: RecordFix | null;
}

export interface DomainView {
  id: string;
  domain: string;
  status: DomainStatus;
  dkimSelector: string | null;
  checkedAt: number | null;
  failingSince: number | null;
  /** The workspace's main domain: never used for cold campaigns (AC-F022-3). */
  main: boolean;
  /** Cold sends from its mailboxes wait until it passes (AC-F022-1, AC-F022-2). */
  sendsPaused: boolean;
  mailboxes: { addresses: string[]; max: number };
  /** How its email was received lately (CR-169). */
  delivery: DomainDelivery;
  /** In the order MX, SPF, DKIM, DMARC; empty before the first check. */
  records: RecordView[];
}

export function viewOf(
  row: DomainRow,
  mailboxes: readonly DomainMailbox[],
  mainDomain: string | null,
  delivery: DomainDelivery,
): DomainView {
  const { checks } = row;
  return {
    id: row.id,
    domain: row.domain,
    status: row.status,
    dkimSelector: row.dkimSelector,
    checkedAt: row.checkedAt,
    failingSince: row.failingSince,
    main: row.domain === mainDomain,
    sendsPaused: row.status !== "passing",
    mailboxes: {
      addresses: mailboxes.map((mailbox) => mailbox.address),
      max: MAX_MAILBOXES_PER_DOMAIN,
    },
    delivery,
    records:
      checks === null
        ? []
        : DNS_RECORDS.map((kind) => ({
            kind,
            ...checks[kind],
            fix: fixFor(kind, row.domain, checks, row.dkimSelector, mailboxes),
          })),
  };
}
