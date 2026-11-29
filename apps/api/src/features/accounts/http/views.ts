/** How an account and its parts are answered (CR-124). */
import type { z } from "@hono/zod-openapi";
import type {
  Account,
  CommitmentRow,
  ContactRow,
  IntroductionRow,
  NoteRow,
  NoteVersionRow,
  RelationshipRow,
  SuggestionRow,
} from "../store.ts";
import type { accountAttributesSchema } from "../../attributes/index.ts";
import type {
  accountSchema,
  commitmentSchema,
  introductionSchema,
  noteSchema,
  relationshipSchema,
  suggestionSchema,
} from "./schemas.ts";

export function commitmentView(row: CommitmentRow): z.infer<typeof commitmentSchema> {
  return {
    id: row.id,
    kind: row.kind,
    text: row.text,
    value: row.value ?? null,
    contactId: row.contactId,
    toAddress: row.toAddress,
    saidAt: row.saidAt,
    threadId: row.threadId,
    messageId: row.messageId,
    source: row.source,
    changedBy: row.changedBy,
    changedAt: row.updatedAt,
  };
}

export function suggestionView(row: SuggestionRow): z.infer<typeof suggestionSchema> {
  return {
    id: row.id,
    kind: row.kind,
    text: row.text,
    value: row.value ?? null,
    contactId: row.contactId,
    toAddress: row.toAddress,
    saidAt: row.saidAt,
    threadId: row.threadId,
    messageId: row.messageId,
    origin: row.origin,
    status: row.status,
    decidedBy: row.decidedBy,
    decidedAt: row.decidedAt,
    commitmentId: row.commitmentId,
  };
}

export function noteView(
  row: NoteRow,
  versions: readonly NoteVersionRow[] = [],
): z.infer<typeof noteSchema> {
  return {
    id: row.id,
    text: row.text,
    version: row.version,
    changedBy: row.changedBy,
    changedAt: row.updatedAt,
    versions: versions.map((each) => ({
      version: each.version,
      text: each.text,
      changedBy: each.changedBy,
      changedAt: each.createdAt,
    })),
  };
}

export function relationshipView(row: RelationshipRow): z.infer<typeof relationshipSchema> {
  return {
    id: row.id,
    kind: row.kind,
    contactId: row.contactId,
    relatedContactId: row.relatedContactId,
    threadId: row.threadId,
    source: row.source,
    changedBy: row.changedBy,
    changedAt: row.updatedAt,
  };
}

export function introductionView(row: IntroductionRow): z.infer<typeof introductionSchema> {
  return {
    name: row.name,
    introducedBy: row.introducedBy,
    threadId: row.threadId,
    introducedAt: row.createdAt,
  };
}

function domainOf(person: ContactRow): string | null {
  const email = person.email;
  return email === null ? null : email.slice(email.lastIndexOf("@") + 1);
}

/** People grouped by their address's domain: the company's own first, then others, then none. */
function grouped(account: Account) {
  const groups = new Map<string | null, ContactRow[]>();
  for (const person of account.people) {
    const domain = domainOf(person);
    groups.set(domain, [...(groups.get(domain) ?? []), person]);
  }
  const rank = (domain: string | null) =>
    domain === account.company.domain ? 0 : domain === null ? 2 : 1;
  return [...groups.entries()]
    .sort(([a], [b]) => rank(a) - rank(b) || (a ?? "").localeCompare(b ?? ""))
    .map(([domain, people]) => ({
      domain,
      people: people.map((person) => ({
        id: person.id,
        name: person.name,
        title: person.title,
        email: person.email,
      })),
    }));
}

export function accountView(
  account: Account,
  attributes: z.infer<typeof accountAttributesSchema>,
): z.infer<typeof accountSchema> {
  const people = new Set(account.people.map((person) => person.id));
  return {
    companyId: account.company.id,
    domain: account.company.domain,
    people: grouped(account),
    relationships: account.relationships
      .filter((row) => people.has(row.contactId) && people.has(row.relatedContactId))
      .map(relationshipView),
    introductions: account.introductions
      .filter((row) => people.has(row.introducedBy))
      .map(introductionView),
    commitments: account.commitments.map(commitmentView),
    suggestions: account.suggestions.map(suggestionView),
    notes: account.notes.map((note) => noteView(note, note.versions)),
    threads: account.threads.map((row) => ({
      threadId: row.threadId,
      subject: row.subject,
      contactId: row.contactId,
      participants: row.participants,
      lastActivityAt: row.lastActivityAt,
    })),
    attributes,
  };
}
