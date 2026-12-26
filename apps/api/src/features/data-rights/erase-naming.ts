/**
 * What names a person in its text only: webhook deliveries and tasks. They
 * are looked up once, before the batch that deletes the person (`erase.ts`).
 */
import { containsAny, webhookDeliveries, type ScopedRepository } from "@ce/db";
import { tasksNaming } from "./erase-tasks.ts";
import type { Person } from "./person.ts";

/** The ids that name the person anywhere: contacts, threads, messages, drafts and enrolments. */
export function personIds(person: Person): string[] {
  return [
    ...person.contactIds,
    ...person.threads.map((thread) => thread.id),
    ...person.messages.map((message) => message.id),
    ...person.draftIds,
    ...person.enrollmentIds,
  ];
}

/** Rows found by what their text says, before the batch that deletes them. */
export interface NamingRows {
  readonly deliveryIds: readonly string[];
  readonly taskIds: readonly string[];
}

/** The workspace's webhook deliveries and tasks that name the person, to delete with them. */
export async function rowsNaming(
  repository: ScopedRepository,
  person: Person,
): Promise<NamingRows> {
  return {
    deliveryIds: await deliveriesNaming(repository, person),
    taskIds: await tasksNaming(repository, {
      contactIds: person.contactIds,
      threadIds: person.threads.map((thread) => thread.id),
      quotes: [...person.addresses, ...person.names],
    }),
  };
}

async function deliveriesNaming(repository: ScopedRepository, person: Person): Promise<string[]> {
  const terms = [...personIds(person), ...person.addresses];
  if (terms.length === 0) return [];
  const rows = await repository.select(webhookDeliveries, {
    where: containsAny(webhookDeliveries.body, terms),
  });
  return rows.map((row) => row.id);
}
