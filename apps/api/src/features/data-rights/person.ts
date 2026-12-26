/**
 * Finding everything a workspace holds about one person (AC-F052-2): their
 * contact and its addresses (from an address or a contact id), their
 * enrolments, every thread they take part in (as the thread's contact or an
 * outside participant), every message of those threads or sent from or to
 * one of their addresses, the drafts of those threads, and the companies
 * their contacts belong to. Addresses are lower case.
 */
import type { Id } from "@ce/core/ids";
import {
  and,
  companies,
  contactEmails,
  contacts,
  containsAny,
  drafts,
  enrollments,
  inJsonList,
  isNull,
  mailboxes,
  messages,
  ne,
  or,
  resultEnrollments,
  resultSends,
  threadParticipants,
  threads,
  type ScopedRepository,
} from "@ce/db";
import { normalizeAddress } from "../suppression/index.ts";

export interface PersonQuery {
  readonly email: string | null;
  readonly contactId: Id<"ct"> | null;
}

export interface FoundMessage {
  readonly id: string;
  readonly rawKey: string | null;
}

export interface Person {
  readonly contactIds: readonly Id<"ct">[];
  readonly addresses: readonly string[];
  /** The contacts' full names (two words or more), to find evidence that names them. */
  readonly names: readonly string[];
  readonly companyDomains: readonly string[];
  /** Their companies, which name-only introductions are matched within (CR-139). */
  readonly companyIds: readonly string[];
  readonly enrollmentIds: readonly string[];
  readonly threads: readonly { id: string; mailboxId: string }[];
  readonly messages: readonly FoundMessage[];
  readonly draftIds: readonly string[];
  /** Subject lines results count for them alone: an AI-written one can greet them by name (CR-163). */
  readonly subjectKeys: readonly string[];
}

const FULL_NAME = /\S\s+\S/;

const unique = <Value>(values: readonly Value[]): Value[] => [...new Set(values)];

async function contactsOf(repository: ScopedRepository, query: PersonQuery) {
  const firstAddresses = query.email === null ? [] : [normalizeAddress(query.email)];
  const firstContacts: string[] = query.contactId === null ? [] : [query.contactId];
  const linked = await repository.select(contactEmails, {
    where: or(
      inJsonList(contactEmails.address, firstAddresses),
      inJsonList(contactEmails.contactId, firstContacts),
    ),
  });
  const contactIds = unique([...firstContacts, ...linked.map((row) => row.contactId)]);
  const rows = await repository.select(contacts, {
    where: or(inJsonList(contacts.id, contactIds), inJsonList(contacts.email, firstAddresses)),
  });
  const ids = unique([...contactIds, ...rows.map((row) => row.id)]);
  const emails = await repository.select(contactEmails, {
    where: inJsonList(contactEmails.contactId, ids),
  });
  const addresses = unique([
    ...firstAddresses,
    ...rows.flatMap((row) => (row.email === null ? [] : [row.email])),
    ...emails.map((row) => row.address),
  ]);
  return { rows, addresses };
}

async function threadsOf(
  repository: ScopedRepository,
  contactIds: readonly string[],
  addresses: readonly string[],
  messageThreadIds: readonly string[],
) {
  // A thread they were only copied on is someone else's conversation: it stays (CR-139).
  const participants = await repository.select(threadParticipants, {
    where: and(
      inJsonList(threadParticipants.address, addresses),
      ne(threadParticipants.role, "cc"),
    ),
  });
  return repository.select(threads, {
    where: or(
      inJsonList(threads.contactId, contactIds),
      inJsonList(threads.id, [...participants.map((row) => row.threadId), ...messageThreadIds]),
    ),
  });
}

/**
 * The messages from or addressed to `addresses`, and those with `ids`. No
 * index says who a message is from or to, so only the ones that may name them
 * are read (CR-235): a thread keeps everyone in it but the mailbox itself as
 * a participant, which leaves the messages in no thread yet and those of a
 * mailbox of theirs.
 */
async function messagesOf(
  repository: ScopedRepository,
  addresses: readonly string[],
  ids: readonly string[],
) {
  const [participants, own] = await Promise.all([
    repository.select(threadParticipants, {
      where: inJsonList(threadParticipants.address, addresses),
    }),
    repository.select(mailboxes, { where: inJsonList(mailboxes.address, addresses) }),
  ]);
  const quoted = addresses.map((address) => JSON.stringify(address));
  const threadIds = unique(participants.map((row) => row.threadId));
  const mailboxIds = own.map((row) => row.id);
  const named = or(
    inJsonList(messages.fromAddress, addresses),
    quoted.length === 0 ? undefined : containsAny(messages.addresses, quoted),
  );
  const listed = [
    { list: ids, where: inJsonList(messages.id, ids) },
    { list: threadIds, where: and(inJsonList(messages.threadId, threadIds), named) },
    { list: mailboxIds, where: and(inJsonList(messages.mailboxId, mailboxIds), named) },
  ];
  const direct = await Promise.all(
    [
      and(isNull(messages.threadId), named),
      ...listed.flatMap(({ list, where }) => (list.length === 0 ? [] : [where])),
    ].map((where) => repository.select(messages, { where })),
  );
  return [...new Map(direct.flat().map((row) => [row.id, row])).values()];
}

/** The subject lines in results that only their own enrolments were sent. */
async function subjectKeysOf(
  repository: ScopedRepository,
  contactIds: readonly string[],
  enrollmentIds: readonly string[],
): Promise<string[]> {
  const mine = await repository.select(resultEnrollments, {
    where: or(
      inJsonList(resultEnrollments.enrollmentId, enrollmentIds),
      inJsonList(resultEnrollments.contactId, contactIds),
    ),
  });
  const keys = unique(mine.flatMap((row) => row.subjectKey ?? []));
  if (keys.length === 0) return [];
  const own = new Set(mine.map((row) => row.enrollmentId));
  const using = await repository.select(resultEnrollments, {
    where: inJsonList(resultEnrollments.subjectKey, keys),
  });
  const shared = new Set(
    using.flatMap((row) => (own.has(row.enrollmentId) ? [] : [row.subjectKey])),
  );
  return keys.filter((key) => !shared.has(key));
}

/** Everything the workspace holds about the person; empty lists when it holds nothing. */
export async function findPerson(
  repository: ScopedRepository,
  query: PersonQuery,
): Promise<Person> {
  const { rows, addresses } = await contactsOf(repository, query);
  const contactIds = unique(rows.map((row) => row.id as Id<"ct">));
  const enrolled = await repository.select(enrollments, {
    where: or(
      inJsonList(enrollments.address, addresses),
      inJsonList(enrollments.contactId, contactIds),
    ),
  });
  const enrollmentIds = enrolled.map((row) => row.id);
  const sends = await repository.select(resultSends, {
    where: inJsonList(resultSends.enrollmentId, enrollmentIds),
  });
  const direct = await messagesOf(repository, addresses, [
    ...sends.map((row) => row.messageId),
    ...enrolled.flatMap((row) => (row.firstMessageId === null ? [] : [row.firstMessageId])),
  ]);
  // Messages they wrote, were sent or were addressed to; one they were only copied on stays.
  const mine = new Set(addresses);
  const sent = new Set([
    ...sends.map((row) => row.messageId),
    ...enrolled.flatMap((row) => (row.firstMessageId === null ? [] : [row.firstMessageId])),
  ]);
  const theirs = direct.filter(
    (row) =>
      mine.has(row.fromAddress) ||
      sent.has(row.id) ||
      row.addresses.to.some((address) => mine.has(address.toLowerCase())),
  );
  const found = await threadsOf(
    repository,
    contactIds,
    addresses,
    theirs.flatMap((row) => (row.threadId === null ? [] : [row.threadId])),
  );
  const threadIds = found.map((row) => row.id);
  const inThreads = await repository.select(messages, {
    where: inJsonList(messages.threadId, threadIds),
  });
  const allMessages = new Map(
    [...theirs, ...inThreads].map((row) => [row.id, { id: row.id, rawKey: row.rawKey }]),
  );
  const draftRows = await repository.select(drafts, {
    where: or(inJsonList(drafts.threadId, threadIds), inJsonList(drafts.contactId, contactIds)),
  });
  const companyRows = await repository.select(companies, {
    where: inJsonList(
      companies.id,
      rows.map((row) => row.companyId),
    ),
  });
  return {
    contactIds,
    addresses,
    names: unique(
      rows.flatMap((row) =>
        row.name !== null && FULL_NAME.test(row.name) ? [row.name.trim()] : [],
      ),
    ),
    companyDomains: unique(companyRows.map((row) => row.domain)),
    companyIds: unique(companyRows.map((row) => row.id)),
    enrollmentIds,
    threads: found.map((row) => ({ id: row.id, mailboxId: row.mailboxId })),
    messages: [...allMessages.values()],
    draftIds: draftRows.map((row) => row.id),
    subjectKeys: await subjectKeysOf(repository, contactIds, enrollmentIds),
  };
}
