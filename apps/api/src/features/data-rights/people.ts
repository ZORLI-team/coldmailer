/**
 * Deleting a person everywhere in a workspace (AC-F052-2, AC-F052-3): each
 * of their addresses is first suppressed with reason `deleted` (CR-048), so
 * nothing is sent to them again and only the address's hash is kept; then
 * one batch deletes what the workspace holds about them (`erase.ts`) with
 * the audit row and `person.deleted`. Before that batch their raw messages
 * leave R2, with the workspace's export zips and, when asked, the stored
 * pages of their companies' sites (CR-072): a run that fails half way still
 * finds the rows that name them when it is tried again (CR-223). Deleting
 * the same person again finds nothing and changes nothing but the audit log. Data
 * copied to HubSpot while the CRM sync existed (T-062, removed by CR-147)
 * is not reached: it is deleted there.
 */
import { R2_DELETE_KEYS_MAX } from "@ce/core/constants";
import { createEvent, getEvent } from "@ce/core/events";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { auditLog, inJsonList, placeMarks, trackingEvents } from "@ce/db";
import { commitAndDispatch } from "../../events/publish.ts";
import type { EventRuntime } from "../../events/runtime.ts";
import { forgetPages } from "../../workflows/research/fetch/cache.ts";
import { addressHashOf, suppressAddress } from "../suppression/index.ts";
import { eraseStatements } from "./erase.ts";
import { personIds, rowsNaming } from "./erase-naming.ts";
import { DATA_RIGHTS_ERRORS } from "./errors.ts";
import { deleteExports } from "./retention.ts";
import { findPerson, type Person } from "./person.ts";
import { AppError } from "@ce/core/errors";

export interface DeletePersonRequest {
  readonly workspaceId: Id<"ws">;
  /** Who asked (audited). */
  readonly actor: string;
  readonly correlationId: string;
  readonly email: string | null;
  readonly contactId: Id<"ct"> | null;
  /** Also delete the stored pages of the person's companies' sites. */
  readonly researchPages: boolean;
  /**
   * Suppress the address even when the workspace held nothing of the person
   * (someone asking never to be contacted). True on a self-hosted instance;
   * false in hosted mode, where the account-wide list would let one
   * workspace stop every other emailing an address (CR-123, SEC-5).
   */
  readonly suppressUnknown: boolean;
}

export interface DeletePersonDeps {
  readonly runtime: EventRuntime;
  readonly blobs: R2Bucket;
  readonly logger: Logger;
}

export interface DeletedPerson {
  contacts: number;
  addresses: number;
  suppressed: number;
  threads: number;
  messages: number;
  drafts: number;
  enrollments: number;
  trackingEvents: number;
  webhookDeliveries: number;
  pages: number;
}

async function deleteObjects(blobs: R2Bucket, keys: readonly string[]): Promise<void> {
  for (let at = 0; at < keys.length; at += R2_DELETE_KEYS_MAX)
    await blobs.delete(keys.slice(at, at + R2_DELETE_KEYS_MAX));
}

function rawKeys(workspaceId: Id<"ws">, person: Person): string[] {
  return [
    ...new Set(
      person.messages.flatMap((message) => [
        message.rawKey ?? `raw/${workspaceId}/${message.id}.eml`,
        `raw/${workspaceId}/${message.id}.eml`,
      ]),
    ),
  ];
}

/** Whether the workspace held anything of the person: a contact, an enrolment, a thread or a message. */
function heldBy(person: Person): boolean {
  return (
    person.contactIds.length > 0 ||
    person.enrollmentIds.length > 0 ||
    person.threads.length > 0 ||
    person.messages.length > 0
  );
}

async function suppressAll(
  deps: DeletePersonDeps,
  request: DeletePersonRequest,
  person: Person,
): Promise<number> {
  if (!request.suppressUnknown && !heldBy(person)) return 0;
  let suppressed = 0;
  for (const address of person.addresses) {
    const outcome = await suppressAddress(
      { runtime: deps.runtime, logger: deps.logger },
      {
        workspaceId: request.workspaceId,
        address,
        reason: "deleted",
        contactId: person.contactIds[0] ?? null,
        unsubscribe: null,
        actor: request.actor,
        correlationId: request.correlationId,
      },
    );
    if (outcome === "suppressed") suppressed += 1;
  }
  return suppressed;
}

async function erase(
  deps: DeletePersonDeps,
  request: DeletePersonRequest,
  person: Person,
  counts: { trackingEvents: number },
): Promise<number> {
  const { runtime } = deps;
  const repository = runtime.db.forWorkspace(request.workspaceId);
  const naming = await rowsNaming(repository, person);
  const addressHashes = await Promise.all(person.addresses.map((each) => addressHashOf(each)));
  const uow = repository.unitOfWork();
  for (const query of eraseStatements(repository, runtime.db.forInstance(), person, naming))
    uow.add(query);
  // Last: deleting their rows noted their ids as places to work out again (CR-230).
  uow.add(repository.delete(placeMarks, inJsonList(placeMarks.id, personIds(person))));
  uow.add(
    repository.insert(auditLog, {
      actor: request.actor,
      action: "person.deleted",
      subject: addressHashes[0] === undefined ? null : `person:${addressHashes[0]}`,
      before: null,
      after: { contacts: person.contactIds.length, addresses: addressHashes.length },
      correlationId: request.correlationId,
    }),
  );
  const event = createEvent(
    getEvent("person.deleted", 1),
    {
      workspaceId: request.workspaceId,
      subject: addressHashes[0] === undefined ? null : `person:${addressHashes[0]}`,
      actor: request.actor,
      correlationId: request.correlationId,
      payload: {
        contactIds: [...person.contactIds],
        addressHashes,
        threads: person.threads.length,
        messages: person.messages.length,
        drafts: person.draftIds.length,
        trackingEvents: counts.trackingEvents,
        enrollments: person.enrollmentIds.length,
      },
    },
    { newId: runtime.newId, now: runtime.now },
  );
  await commitAndDispatch(runtime, uow, [event], deps.logger);
  return naming.deliveryIds.length;
}

async function countTrackingEvents(
  deps: DeletePersonDeps,
  workspaceId: Id<"ws">,
  person: Person,
): Promise<number> {
  const rows = await deps.runtime.db.forWorkspace(workspaceId).select(trackingEvents, {
    where: inJsonList(
      trackingEvents.messageId,
      person.messages.map((message) => message.id),
    ),
  });
  return rows.length;
}

/** Deletes the person from the workspace; answers what was deleted. */
export async function deletePerson(
  deps: DeletePersonDeps,
  request: DeletePersonRequest,
): Promise<DeletedPerson> {
  const repository = deps.runtime.db.forWorkspace(request.workspaceId);
  const person =
    request.email === null && request.contactId === null
      ? null
      : await findPerson(repository, { email: request.email, contactId: request.contactId });
  if (request.contactId !== null && !(person?.contactIds ?? []).includes(request.contactId))
    throw new AppError(DATA_RIGHTS_ERRORS.personNotFound, {
      details: { contactId: request.contactId },
    });
  const deleted: DeletedPerson = {
    contacts: person?.contactIds.length ?? 0,
    addresses: person?.addresses.length ?? 0,
    suppressed: 0,
    threads: person?.threads.length ?? 0,
    messages: person?.messages.length ?? 0,
    drafts: person?.draftIds.length ?? 0,
    enrollments: person?.enrollmentIds.length ?? 0,
    trackingEvents: 0,
    webhookDeliveries: 0,
    pages: 0,
  };
  if (person === null) return deleted;
  deleted.suppressed = await suppressAll(deps, request, person);
  deleted.trackingEvents = await countTrackingEvents(deps, request.workspaceId, person);
  await deleteObjects(deps.blobs, rawKeys(request.workspaceId, person));
  if (request.researchPages)
    for (const domain of person.companyDomains)
      deleted.pages += await forgetPages(deps.blobs, domain);
  if (heldBy(person)) await deleteExports(deps.runtime, deps.blobs, request.workspaceId);
  deleted.webhookDeliveries = await erase(deps, request, person, deleted);
  deps.logger.info("person deleted", { ...deleted });
  return deleted;
}
