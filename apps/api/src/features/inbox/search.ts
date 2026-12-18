/**
 * Search (AC-F028-3): the FTS5 index `inbox_search` over each message's
 * subject, sender, recipients and cleaned body, limited to the mailboxes the
 * member may read. The operators `from:`, `to:`, `mailbox:` and `company:`
 * become filters; every other word must appear (as a word or the start of
 * one). Words reach FTS5 as quoted phrases, so nothing typed is read as
 * query syntax.
 */
import {
  and,
  inArray,
  inboxSearchDocuments,
  inboxThreads,
  matchesFullText,
  type ScopedRepository,
  type SelectOptions,
  inJsonList,
} from "@ce/db";
import type { VisibleMailbox } from "./visible.ts";

/** The FTS5 table the migration creates beside `inbox_search_documents`. */
export const SEARCH_INDEX = "inbox_search";

export const SEARCH_OPERATORS = Object.freeze(["from", "to", "mailbox", "company"] as const);
type Operator = (typeof SEARCH_OPERATORS)[number];

export interface ParsedSearch {
  readonly words: readonly string[];
  readonly from: readonly string[];
  readonly to: readonly string[];
  readonly mailbox: readonly string[];
  readonly company: readonly string[];
}

const TERM = /(?:(\w+):)?(?:"([^"]*)"|(\S+))/g;
const SEARCHABLE = /[\p{L}\p{N}]/u;

function isOperator(name: string): name is Operator {
  return (SEARCH_OPERATORS as readonly string[]).includes(name);
}

/** Splits what was typed into words and operator values (quotes keep a value whole). */
export function parseSearch(text: string): ParsedSearch {
  const parsed = { words: [], from: [], to: [], mailbox: [], company: [] } as {
    [Key in keyof ParsedSearch]: string[];
  };
  for (const match of text.matchAll(TERM)) {
    const name = match[1]?.toLowerCase();
    const value = (match[2] ?? match[3] ?? "").trim().toLowerCase();
    if (value === "" || !SEARCHABLE.test(value)) continue;
    if (name !== undefined && isOperator(name)) parsed[name].push(value);
    else parsed.words.push(name === undefined ? value : `${name}:${value}`);
  }
  return parsed;
}

const phrase = (value: string) => `"${value.replaceAll('"', '""')}"`;

/** The FTS5 query for the words and the address operators, or null when there is none. */
export function fullTextQuery(
  search: ParsedSearch,
  companyDomains: readonly string[],
): string | null {
  const parts = [
    ...search.words.filter((word) => SEARCHABLE.test(word)).map((word) => `${phrase(word)}*`),
    ...search.from.map((value) => `sender : ${phrase(value)}`),
    ...search.to.map((value) => `recipients : ${phrase(value)}`),
    ...(companyDomains.length === 0
      ? []
      : [
          `(${companyDomains.map((domain) => `{sender recipients} : ${phrase(domain)}`).join(" OR ")})`,
        ]),
  ];
  return parts.length === 0 ? null : parts.join(" AND ");
}

const COMPANY_ID = /^co_[0-9a-z]{26}$/;

/**
 * The mailboxes `mailbox:` keeps (by id or address; none when nothing it
 * names is visible), and the conditions search adds to the thread query.
 * `company:` takes a company id (`co_...`) or a domain its people write from.
 */
export function searchConditions(
  repository: ScopedRepository,
  search: ParsedSearch,
  mailboxes: readonly (VisibleMailbox & { address: string })[],
): { mailboxes: VisibleMailbox[]; where: SelectOptions["where"] } {
  const kept =
    search.mailbox.length === 0
      ? [...mailboxes]
      : mailboxes.filter(
          (mailbox) =>
            search.mailbox.includes(mailbox.id.toLowerCase()) ||
            search.mailbox.includes(mailbox.address),
        );
  const companyIds = search.company
    .filter((value) => COMPANY_ID.test(value))
    .map((value) => `co_${value.slice(3).toUpperCase()}`);
  const domains = search.company.filter((value) => !COMPANY_ID.test(value));
  const query = fullTextQuery(search, domains);
  return {
    mailboxes: kept,
    where: and(
      companyIds.length === 0 ? undefined : inJsonList(inboxThreads.companyId, companyIds),
      query === null
        ? undefined
        : inArray(
            inboxThreads.threadId,
            repository.values(
              inboxSearchDocuments,
              inboxSearchDocuments.threadId,
              matchesFullText(inboxSearchDocuments.seq, SEARCH_INDEX, query),
            ),
          ),
    ),
  };
}
