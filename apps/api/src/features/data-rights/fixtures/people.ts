/**
 * People for the data rights tests: a company with two contacts, each with
 * a thread stored as the inbound sync stores it (raw copies in local R2) and
 * indexed by the inbox's handlers, a triage label, a reply draft with its
 * versions, approval and reminder, tracked links and labelled opens, an
 * enrolment with its instance address row and results, an angle and its
 * review, evidence that quotes them, a webhook delivery naming their thread
 * and an approved answer saved from their draft. Every address is on a
 * reserved `.example` domain; nothing reaches a mail host.
 */
import { newId, type Id } from "@ce/core/ids";
import {
  companies,
  companyClaims,
  contactEmails,
  contacts,
  eq,
  evidence,
  siteSignals,
  threads,
} from "@ce/db";
import {
  consume,
  labelled,
  storedThread,
  type StoredThread,
} from "../../inbox/fixtures/threads.ts";
import { database } from "../../inbox/fixtures/inbox.ts";
import { accountRows } from "./account-rows.ts";
import { taskRows } from "./task-rows.ts";
import { MAILBOX, mailRows, outreachRows, T0, type RowContext } from "./rows.ts";

export { MAILBOX } from "./rows.ts";

export interface SeededCompany {
  readonly companyId: Id<"co">;
  readonly domain: string;
}

export interface SeededPerson {
  readonly contactId: Id<"ct">;
  readonly email: string;
  readonly alias: string;
  readonly name: string;
  readonly threadId: Id<"thr">;
  readonly messageIds: Id<"msg">[];
  readonly draftId: Id<"drf">;
  readonly enrollmentId: Id<"enr">;
  readonly deliveryId: Id<"dlv">;
}

export async function seededCompany(workspaceId: Id<"ws">): Promise<SeededCompany> {
  const companyId = newId("co");
  const domain = `acme-${crypto.randomUUID().slice(0, 8)}.example`;
  const db = database();
  await db.batch([
    db.forWorkspace(workspaceId).insert(companies, {
      id: companyId,
      name: "Acme",
      domain,
      employees: null,
      industry: null,
      location: null,
      status: "new",
      source: "csv",
      importId: null,
      addedBy: "test",
    }),
    db.forWorkspace(workspaceId).insert(evidence, {
      companyId,
      run: 1,
      rank: 1,
      sourceUrl: `https://${domain}/about`,
      pageTitle: "About",
      snippet: "Acme sends invoices to agencies every month.",
      supports: "signals",
      capturedAt: T0,
      pageHash: "0".repeat(64),
    }),
  ]);
  return { companyId, domain };
}

function contactRows(
  company: SeededCompany,
  person: { id: Id<"ct">; email: string; alias: string; name: string },
) {
  const contact = {
    id: person.id,
    companyId: company.companyId,
    email: person.email,
    name: person.name,
    firstName: person.name.split(" ")[0] ?? null,
    title: "Head of Finance",
    timeZone: null,
    status: "new",
    importId: null,
    addedBy: "test",
  };
  const address = (value: string) => ({
    address: value,
    contactId: person.id,
    companyId: company.companyId,
    domain: company.domain,
    source: "import" as const,
    sourceDetail: null,
    pattern: null,
    status: "valid" as const,
    reason: "imported",
    checks: {
      syntax: true,
      mx: "found" as const,
      pattern: "none" as const,
      freeMail: false,
      verifier: null,
    },
    foundAt: T0,
    checkedAt: T0,
    runId: null,
  });
  return { contact, emails: [address(person.email), address(person.alias)] };
}

interface Named {
  readonly name: string;
  readonly local: string;
  readonly email: string;
  readonly alias: string;
}

function named(company: SeededCompany, name: string): Named {
  const local = name.split(" ")[0]?.toLowerCase() ?? "someone";
  return {
    name,
    local,
    email: `${local}@${company.domain}`,
    alias: `${local}.alias@${company.domain}`,
  };
}

/** A thread with the person, indexed and labelled as the inbox's handlers do. */
async function threadWith(workspaceId: Id<"ws">, person: Named): Promise<StoredThread> {
  const { email, name } = person;
  const thread = await storedThread(workspaceId, MAILBOX, `Invoices at Acme for ${name}`, [
    { direction: "outbound", from: MAILBOX.address, to: email, at: T0, text: "Hello there." },
    { direction: "inbound", from: email, to: MAILBOX.address, at: T0 + 60_000, text: "Pricing?" },
  ]);
  await consume([
    ...thread.matched,
    await labelled(workspaceId, thread, { intent: "interested", status: "completed" }),
  ]);
  return thread;
}

/**
 * People at `company`, each with everything the workspace can hold about
 * them. Every thread is indexed before any enrolment exists, so no handler
 * wakes a sequence Workflow the tests never started.
 */
export async function seededPeople(
  workspaceId: Id<"ws">,
  company: SeededCompany,
  names: readonly string[],
): Promise<SeededPerson[]> {
  const people = names.map((name) => named(company, name));
  const threads: StoredThread[] = [];
  for (const person of people) threads.push(await threadWith(workspaceId, person));
  const seeded: SeededPerson[] = [];
  for (const [at, person] of people.entries()) {
    const thread = threads[at];
    if (thread === undefined) throw new Error("no thread");
    seeded.push(await footprint(workspaceId, company, person, thread));
  }
  return seeded;
}

/** One person at `company` with everything the workspace can hold about them. */
export async function seededPerson(workspaceId: Id<"ws">, company: SeededCompany, name: string) {
  const [person] = await seededPeople(workspaceId, company, [name]);
  if (person === undefined) throw new Error("not seeded");
  return person;
}

async function footprint(
  workspaceId: Id<"ws">,
  company: SeededCompany,
  person: Named,
  thread: StoredThread,
): Promise<SeededPerson> {
  const { name, email, alias } = person;
  const contactId = newId("ct");
  const [outbound = newId("msg"), inbound = newId("msg")] = thread.messageIds;
  const draftId = newId("drf");
  const enrollmentId = newId("enr");
  const deliveryId = newId("dlv");
  const runId = newId("cor");
  const rows = contactRows(company, { id: contactId, email, alias, name });
  const db = database();
  const context: RowContext = {
    workspaceId,
    repository: db.forWorkspace(workspaceId),
    instance: db.forInstance(),
    company,
    person,
    contactId,
    thread,
    outbound,
    inbound,
    draftId,
    enrollmentId,
    deliveryId,
    runId,
    evidenceRank: (await db.forWorkspace(workspaceId).select(evidence)).length,
  };
  await db.batch([
    // The account linker (CR-124) made them a contact as their thread was indexed: this one
    // takes its place, with the id and title the tests name.
    context.repository.delete(contacts, eq(contacts.email, email)),
    context.repository.insert(contacts, rows.contact),
    context.repository.update(threads, { contactId }, eq(threads.id, thread.threadId)),
    context.repository.insert(contactEmails, rows.emails),
    ...mailRows(context),
    ...(await outreachRows(context)),
    ...accountRows(context),
    ...taskRows(context),
    // A signal of the workspace's own can match a line that names them (CR-180).
    context.repository.insert(siteSignals, {
      companyId: company.companyId,
      run: 1,
      runId,
      code: newId("sgn"),
      version: 1,
      present: true,
      sourceUrl: `https://${company.domain}/team`,
      pageTitle: "Team",
      snippet: `${name} leads finance at Acme.`,
      capturedAt: T0,
      pageHash: "1".repeat(64),
      pagesChecked: 1,
      rendered: false,
      observedAt: T0,
    }),
  ]);
  return {
    contactId,
    email,
    alias,
    name,
    threadId: thread.threadId,
    messageIds: thread.messageIds,
    draftId,
    enrollmentId,
    deliveryId,
  };
}

/** Claims the company for a campaign through the person's enrolment. */
export async function claimedBy(
  workspaceId: Id<"ws">,
  company: SeededCompany,
  person: SeededPerson,
) {
  const db = database();
  await db.batch([
    db.forWorkspace(workspaceId).insert(companyClaims, {
      companyDomain: company.domain,
      companyId: company.companyId,
      campaignId: newId("cmp"),
      enrollmentId: person.enrollmentId,
      claimedBy: "test",
    }),
  ]);
}
