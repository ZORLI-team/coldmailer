/**
 * What one threaded message adds to its company's account (CR-124), run on
 * `thread.matched` for every message the workspace sends or reads:
 *
 * 1. A thread that names no company is linked to the company of its
 *    prospect's business domain, made from the domain when the workspace
 *    has none (personal mail domains are never grouped); the inbox row
 *    follows.
 * 2. Each new business address at a company the workspace keeps becomes a
 *    contact, and a thread without a contact names its prospect.
 * 3. A reply that copies in a colleague, or names their address ("please
 *    contact ana@...") or only their name ("talk to Raj", CR-128,
 *    `introductions.ts`), records who introduced them; a name no single
 *    contact matches yet is kept and linked once one does, unless it is
 *    the name of someone on our own team (CR-130, `teammates.ts`).
 * 4. Prices, discounts, terms, promises and next steps in our own text
 *    become commitments, to the person we wrote to.
 *
 * Everything is read first and written in the handler's one batch, so a
 * retried event writes nothing twice (inserts skip what exists).
 */
import { INTRODUCTIONS_PER_MESSAGE_MAX } from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import {
  accountCommitments,
  accountRelationships,
  and,
  companies,
  contacts,
  eq,
  inboxThreads,
  isNull,
  mailboxes,
  messages,
  threads,
  type Row,
  type ScopedQuery,
  type ScopedRepository,
} from "@ce/db";
import { readStored, type BlobReader, type ReadMessage } from "../triage/read.ts";
import { companyDomainOf } from "../sequences/company.ts";
import { introductionWrites, namesIntroducedIn, type NamedIntroduction } from "./introductions.ts";
import { addressesIn, commitmentsIn } from "./parse.ts";
import {
  companyIdOf,
  namesOf,
  plannedPeople,
  planPeople,
  type DeletedAmong,
  settleCreated,
  settleInvented,
  type PeoplePlan,
} from "./people.ts";

export interface LinkContext {
  readonly repository: ScopedRepository;
  add(query: ScopedQuery<unknown>): void;
  /** Our own team's names, never kept as introductions (CR-130); none when left out. */
  readonly team?: () => Promise<readonly string[]>;
  /** Which addresses belong to deleted people (CR-223); none when left out. */
  readonly deleted?: DeletedAmong;
}

type MessageRow = Row<typeof messages>;
type ThreadRow = Row<typeof threads>;

async function one<T>(rows: PromiseLike<T[]>): Promise<T | null> {
  const [row] = await rows;
  return row ?? null;
}

async function readOrNull(blobs: BlobReader, key: string | null): Promise<ReadMessage | null> {
  if (key === null) return null;
  // A message whose raw copy cannot be read still links; it adds no commitments.
  return await readStored(blobs, key).catch(() => null);
}

/** The thread's other messages' addresses: who was already in the conversation. */
async function earlierAddresses(repository: ScopedRepository, message: MessageRow) {
  const rows = await repository.select(messages, {
    where: eq(messages.threadId, message.threadId ?? ""),
  });
  return new Set(
    rows
      .filter((row) => row.id !== message.id)
      .flatMap((row) => [row.fromAddress, ...row.addresses.to, ...row.addresses.cc])
      .map((address) => address.toLowerCase()),
  );
}

interface Parties {
  readonly from: string;
  readonly outsiders: readonly string[];
  readonly prospect: string | null;
  readonly introduced: readonly string[];
  readonly named: readonly NamedIntroduction[];
}

async function partiesOf(
  repository: ScopedRepository,
  message: MessageRow,
  text: string,
  companyDomain: string | null,
): Promise<Parties> {
  const box = await one(
    repository.select(mailboxes, { where: eq(mailboxes.id, message.mailboxId), limit: 1 }),
  );
  const inbound = message.direction === "inbound";
  const from = message.fromAddress.toLowerCase();
  const ours = new Set([box?.address.toLowerCase() ?? "", ...(inbound ? [] : [from])]);
  const recipients = [...message.addresses.to, ...message.addresses.cc]
    .map((address) => address.toLowerCase())
    .filter((address) => !ours.has(address));
  const prospect = inbound ? from : (recipients[0] ?? null);
  const senderDomain = companyDomainOf(from);
  let introduced: string[] = [];
  let named: NamedIntroduction[] = [];
  if (inbound && senderDomain !== null && senderDomain === companyDomain) {
    named = namesIntroducedIn(text);
    const earlier = await earlierAddresses(repository, message);
    introduced = [...new Set([...recipients, ...addressesIn(text)])]
      .filter(
        (address) =>
          address !== from &&
          !ours.has(address) &&
          !earlier.has(address) &&
          companyDomainOf(address) === senderDomain,
      )
      .slice(0, INTRODUCTIONS_PER_MESSAGE_MAX);
  }
  const outsiders = [...new Set([...(inbound ? [from] : []), ...recipients, ...introduced])];
  return { from, outsiders, prospect, introduced, named };
}

/** Points the thread (and its inbox row) at `companyId` and its prospect, where it names none. */
function linkThread(context: LinkContext, thread: ThreadRow, plan: PeoplePlan, parties: Parties) {
  const { repository } = context;
  const domain = parties.prospect === null ? null : companyDomainOf(parties.prospect);
  if (thread.companyId === null && domain !== null && plan.companyIds.has(domain)) {
    const companyId = companyIdOf(repository, domain);
    context.add(
      repository.update(
        threads,
        { companyId },
        and(eq(threads.id, thread.id), isNull(threads.companyId)),
      ),
    );
    context.add(
      repository.update(
        inboxThreads,
        { companyId },
        and(eq(inboxThreads.threadId, thread.id), isNull(inboxThreads.companyId)),
      ),
    );
  }
  const prospect = parties.prospect;
  if (thread.contactId !== null || prospect === null || !plan.contactIds.has(prospect)) return;
  const contactId = repository.first(contacts, contacts.id, {
    where: eq(contacts.email, prospect),
  });
  context.add(
    repository.update(
      threads,
      { contactId },
      and(eq(threads.id, thread.id), isNull(threads.contactId)),
    ),
  );
  context.add(
    repository.update(
      inboxThreads,
      { contactId },
      and(eq(inboxThreads.threadId, thread.id), isNull(inboxThreads.contactId)),
    ),
  );
}

function introductions(
  context: LinkContext,
  message: MessageRow,
  companyId: string,
  plan: PeoplePlan,
  parties: Parties,
) {
  const introducer = plan.contactIds.get(parties.from);
  if (introducer === undefined) return;
  for (const address of parties.introduced) {
    const contactId = plan.contactIds.get(address);
    if (contactId === undefined) continue;
    context.add(
      context.repository.insert(
        accountRelationships,
        {
          id: newId("rel"),
          companyId,
          kind: "introduced_by",
          contactId,
          relatedContactId: introducer,
          threadId: message.threadId,
          mailboxId: message.mailboxId,
          source: "extracted",
          changedBy: "system",
        },
        { ignoreConflicts: true },
      ),
    );
  }
}

function commitments(
  context: LinkContext,
  message: MessageRow,
  companyId: string,
  plan: PeoplePlan,
  parties: Parties,
  text: string,
) {
  for (const commitment of commitmentsIn(text))
    context.add(
      context.repository.insert(
        accountCommitments,
        {
          id: newId("cmt"),
          companyId,
          kind: commitment.kind,
          text: commitment.text,
          value: commitment.value,
          contactId:
            parties.prospect === null ? null : (plan.contactIds.get(parties.prospect) ?? null),
          toAddress: parties.prospect,
          saidAt: message.sentAt ?? message.createdAt,
          threadId: message.threadId,
          messageId: message.id,
          mailboxId: message.mailboxId,
          source: "extracted",
          changedBy: "system",
          dedupeKey: `${message.id}:${commitment.key}`,
        },
        { ignoreConflicts: true },
      ),
    );
}

/** Adds what `messageId` tells its company's account to the handler's batch. */
export async function linkMessage(
  context: LinkContext,
  blobs: BlobReader,
  ids: { readonly threadId: string; readonly messageId: string },
): Promise<void> {
  const { repository } = context;
  const [thread, message] = await Promise.all([
    one(repository.select(threads, { where: eq(threads.id, ids.threadId), limit: 1 })),
    one(repository.select(messages, { where: eq(messages.id, ids.messageId), limit: 1 })),
  ]);
  if (thread === null || message === null) return;
  const read = await readOrNull(blobs, message.rawKey);
  const text = read?.text ?? "";
  const known =
    thread.companyId === null
      ? null
      : await one(
          repository.select(companies, { where: eq(companies.id, thread.companyId), limit: 1 }),
        );
  const companyDomain =
    thread.companyId === null ? companyDomainOf(message.fromAddress) : (known?.domain ?? null);
  const parties = await partiesOf(repository, message, text, companyDomain);
  const names = namesOf(read?.headers);
  const prospectDomain = parties.prospect === null ? null : companyDomainOf(parties.prospect);
  const add = (query: ScopedQuery<unknown>) => {
    context.add(query);
  };
  const plan = await planPeople(repository, add, {
    addresses: parties.outsiders,
    makeCompanyFor: thread.companyId === null ? prospectDomain : null,
    names,
    deleted: context.deleted,
  });
  linkThread(context, thread, plan, parties);
  const companyId =
    thread.companyId ??
    (prospectDomain === null ? null : (plan.companyIds.get(prospectDomain) ?? null));
  if (companyId === null) return;
  if (message.direction === "inbound") introductions(context, message, companyId, plan, parties);
  else commitments(context, message, companyId, plan, parties, text);
  const introducer =
    message.direction === "inbound" ? plan.contactIds.get(parties.from) : undefined;
  const { threadId, id: messageId, mailboxId } = message;
  const writes = await introductionWrites(repository, {
    companyId,
    people: plannedPeople(plan, names, companyId),
    named: parties.named,
    ...(context.team === undefined ? {} : { team: context.team }),
    from:
      introducer === undefined
        ? null
        : { companyId, introducedBy: introducer, threadId, messageId, mailboxId },
  });
  for (const query of writes) context.add(query);
  settleCreated(repository, add, plan);
  settleInvented(repository, add, plan);
}
