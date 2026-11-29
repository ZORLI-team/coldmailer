/**
 * The timeline's attribute and history entries (CR-131, CR-133): each
 * company or contact attribute value as the account history kept it (set,
 * changed with the value before, or cleared), the current value of one
 * whose history starts later (set before CR-133), and the commitments,
 * notes, relationships and pending introductions someone removed, with who
 * and when. A removal from a mailbox the reader may not read stays hidden,
 * as the entry it removed was; notes are everyone's who may see the
 * company. Member attributes and archived attributes are never shown.
 */
import {
  accountHistory,
  attributeDefinitions,
  attributeValues,
  eq,
  inJsonList,
  isNull,
  type AttributeValue,
  type Row,
  type ScopedRepository,
} from "@ce/db";
import type { CompanyRow, ContactRow, Readable } from "./store.ts";
import type { TimelineEntry } from "./timeline-entries.ts";

type HistoryRow = Row<typeof accountHistory>;
type DefinitionRow = Row<typeof attributeDefinitions>;
const SEQ_DIGITS = 12;

export function personName(person: ContactRow | undefined, fallback: string | null): string | null {
  return person?.name ?? person?.email ?? fallback;
}

const shown = (value: AttributeValue) => String(value);

/** One history row as a timeline entry, or null when it is not the reader's or no longer shown. */
function historyEntry(
  row: HistoryRow,
  people: ReadonlyMap<string, ContactRow>,
  names: ReadonlyMap<string, string>,
  definitions: ReadonlyMap<string, DefinitionRow>,
): TimelineEntry | null {
  const base = {
    key: `hist:${String(row.seq).padStart(SEQ_DIGITS, "0")}`,
    at: row.changedAt,
    threadId: row.threadId,
    by: row.changedBy,
  };
  const person = (id: string | null, fallback: string | null) =>
    personName(id === null ? undefined : people.get(id), fallback);
  const detail = row.detail;
  if (row.kind === "attribute_changed") {
    const definition = definitions.get(row.subjectId);
    if (definition === undefined || row.entityId === null) return null;
    const about = {
      attribute: { key: definition.key, title: definition.title },
      on: names.get(row.entityId) ?? row.entityId,
    };
    if (row.afterValue === null)
      return row.beforeValue === null
        ? null
        : { ...base, ...about, type: "attribute_cleared", previous: shown(row.beforeValue) };
    return {
      ...base,
      ...about,
      type: "attribute_set",
      value: shown(row.afterValue),
      previous: row.beforeValue === null ? null : shown(row.beforeValue),
    };
  }
  if (detail === null) return null;
  if (row.kind === "commitment_removed" && "saidAt" in detail)
    return {
      ...base,
      type: "commitment_removed",
      kind: detail.kind,
      text: detail.text,
      to: person(row.contactId, row.toAddress),
    };
  if (row.kind === "note_removed" && "version" in detail)
    return {
      ...base,
      type: "note_removed",
      noteId: row.subjectId,
      version: detail.version,
      text: detail.text,
    };
  if (row.kind === "relationship_removed" && "kind" in detail && !("text" in detail))
    return {
      ...base,
      type: "relationship_removed",
      kind: detail.kind,
      person: person(row.contactId, null) ?? row.contactId ?? "",
      related: person(row.relatedContactId, null) ?? row.relatedContactId ?? "",
    };
  if (row.kind === "introduction_removed" && "name" in detail)
    return {
      ...base,
      type: "introduction_removed",
      name: detail.name,
      introducedBy: person(row.contactId, null) ?? row.contactId ?? "",
    };
  return null;
}

/** The company's attribute entries and the removals kept in its history, as `readable` may see them. */
export async function historyEntries(
  repository: ScopedRepository,
  company: CompanyRow,
  people: readonly ContactRow[],
  readable: Readable,
): Promise<TimelineEntry[]> {
  const names = new Map<string, string>([[company.id, company.name ?? company.domain]]);
  for (const person of people) names.set(person.id, personName(person, person.id) ?? person.id);
  const [values, definitions, history] = await Promise.all([
    repository.select(attributeValues, {
      where: inJsonList(attributeValues.entityId, [...names.keys()]),
    }),
    repository.select(attributeDefinitions, { where: isNull(attributeDefinitions.archivedAt) }),
    repository.select(accountHistory, { where: eq(accountHistory.companyId, company.id) }),
  ]);
  const byId = new Map(
    definitions.filter((row) => row.appliesTo !== "member").map((row) => [row.id, row]),
  );
  const byPerson = new Map(people.map((person) => [person.id, person]));
  const kept = history.filter((row) => readable(row.mailboxId));
  // A value whose changes the history kept is shown through them, not twice.
  const tracked = new Set(
    kept.flatMap((row) =>
      row.kind === "attribute_changed" ? [`${row.subjectId}:${row.entityId ?? ""}`] : [],
    ),
  );
  const current = values.flatMap((row): TimelineEntry[] => {
    const definition = byId.get(row.attributeId);
    if (definition === undefined || tracked.has(`${row.attributeId}:${row.entityId}`)) return [];
    return [
      {
        type: "attribute_set",
        key: `attr:${row.attributeId}:${row.entityId}`,
        at: row.setAt,
        threadId: null,
        by: row.setBy,
        attribute: { key: definition.key, title: definition.title },
        on: names.get(row.entityId) ?? row.entityId,
        value: shown(row.value),
        previous: null,
      },
    ];
  });
  return [
    ...current,
    ...kept.flatMap((row) => {
      const entry = historyEntry(row, byPerson, names, byId);
      return entry === null ? [] : [entry];
    }),
  ];
}
