/**
 * The statements that delete a person from a workspace (AC-F052-2), for one batch: their threads
 * leave the inbox's counters and search index first (deleting an `inbox_search_documents` row
 * removes its full-text entry through the migration's trigger, CR-053), then their messages, triage
 * labels, tracked links and tracking events (with their labels, CR-087, CR-088), drafts and their
 * versions, approvals and reminders, enrolments and their instance-wide address rows, results rows,
 * meetings they booked (CR-158), angles and reviews, evidence that quotes them, what the account
 * memory recorded as said to them or as their introductions (CR-124; by name only, CR-128), the
 * attributes set on their contact (CR-127), what the account history kept about them (removals and
 * attribute changes, CR-133), contact and addresses, threads and the webhook deliveries whose body
 * names any of them. Rows that only point at them (approved answers saved from their draft, the
 * company claim made by their enrolment) lose the link and stay.
 */
import type { Id } from "@ce/core/ids";
import {
  accountCommitmentSuggestions,
  accountHistory,
  accountCommitments,
  accountIntroductions,
  accountRelationships,
  and,
  angleReviews,
  angles,
  approvedAnswers,
  attributeValues,
  companyClaims,
  contactEmails,
  contacts,
  containsAny,
  draftApprovals,
  draftReminders,
  drafts,
  draftVersions,
  eq,
  enrollments,
  evidence,
  siteSignals,
  inboxSearchDocuments,
  inboxThreads,
  inJsonList,
  meetings,
  messages,
  or,
  resultCounts,
  resultDrafts,
  resultEnrollments,
  resultSends,
  sequenceAddresses,
  threadParticipants,
  threads,
  trackedLinks,
  trackingEvents,
  triageResults,
  webhookDeliveries,
  webhookRetries,
  type ScopedQuery,
  type ScopedRepository,
} from "@ce/db";
import { reindexThread } from "../inbox/index.ts";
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

/** The workspace's webhook deliveries whose body names the person, to delete with them. */
export async function deliveriesNaming(
  repository: ScopedRepository,
  person: Person,
): Promise<string[]> {
  const terms = [...personIds(person), ...person.addresses];
  if (terms.length === 0) return [];
  const rows = await repository.select(webhookDeliveries, {
    where: containsAny(webhookDeliveries.body, terms),
  });
  return rows.map((row) => row.id);
}

/** Their full names and first names as introductions by name keep them. */
function nameKeysOf(names: readonly string[]): string[] {
  const keys = names.map((name) => name.trim().replace(/\s+/g, " ").toLowerCase());
  return [...new Set([...keys, ...keys.map((key) => key.split(" ")[0] ?? key)])];
}

function inboxStatements(repository: ScopedRepository, person: Person): ScopedQuery<unknown>[] {
  // With the messages and labels gone, each thread counts nowhere; then its row goes.
  return person.threads.flatMap((thread) =>
    reindexThread(
      repository,
      { threadId: thread.id as Id<"thr">, mailboxId: thread.mailboxId as Id<"mbx"> },
      { subject: "", at: 0 },
    ),
  );
}

/** Every statement that deletes the person from `repository`'s workspace, in batch order. */
export function eraseStatements(
  repository: ScopedRepository,
  instance: ScopedRepository,
  person: Person,
  deliveryIds: readonly string[],
): ScopedQuery<unknown>[] {
  const workspaceId = repository.workspaceId ?? "";
  const threadIds = person.threads.map((thread) => thread.id);
  const messageIds = person.messages.map((message) => message.id);
  const { contactIds, draftIds, enrollmentIds, addresses } = person;
  const quotes = [...addresses, ...person.names];
  return [
    repository.delete(messages, inJsonList(messages.id, messageIds)),
    repository.delete(
      triageResults,
      or(
        inJsonList(triageResults.messageId, messageIds),
        inJsonList(triageResults.threadId, threadIds),
      ),
    ),
    ...inboxStatements(repository, person),
    repository.delete(inboxThreads, inJsonList(inboxThreads.threadId, threadIds)),
    repository.delete(
      inboxSearchDocuments,
      or(
        inJsonList(inboxSearchDocuments.messageId, messageIds),
        inJsonList(inboxSearchDocuments.threadId, threadIds),
      ),
    ),
    repository.delete(
      threadParticipants,
      or(
        inJsonList(threadParticipants.threadId, threadIds),
        inJsonList(threadParticipants.address, addresses),
      ),
    ),
    repository.delete(threads, inJsonList(threads.id, threadIds)),
    repository.delete(trackedLinks, inJsonList(trackedLinks.messageId, messageIds)),
    repository.delete(trackingEvents, inJsonList(trackingEvents.messageId, messageIds)),
    repository.delete(draftVersions, inJsonList(draftVersions.draftId, draftIds)),
    repository.delete(draftApprovals, inJsonList(draftApprovals.draftId, draftIds)),
    instance.delete(
      draftReminders,
      and(
        eq(draftReminders.draftWorkspaceId, workspaceId),
        inJsonList(draftReminders.draftId, draftIds),
      ),
    ),
    repository.update(
      approvedAnswers,
      { draftId: null },
      inJsonList(approvedAnswers.draftId, draftIds),
    ),
    repository.delete(drafts, inJsonList(drafts.id, draftIds)),
    repository.delete(
      resultDrafts,
      or(
        inJsonList(resultDrafts.threadId, threadIds),
        inJsonList(resultDrafts.enrollmentId, enrollmentIds),
        ...(contactIds.length + draftIds.length === 0
          ? []
          : [containsAny(resultDrafts.key, [...contactIds, ...draftIds])]),
      ),
    ),
    repository.delete(
      resultSends,
      or(
        inJsonList(resultSends.messageId, messageIds),
        inJsonList(resultSends.enrollmentId, enrollmentIds),
      ),
    ),
    repository.delete(
      resultEnrollments,
      or(
        inJsonList(resultEnrollments.enrollmentId, enrollmentIds),
        inJsonList(resultEnrollments.contactId, contactIds),
        inJsonList(resultEnrollments.threadId, threadIds),
      ),
    ),
    // Their own subject lines leave the results by subject; the totals keep the counts.
    repository.delete(
      resultCounts,
      and(eq(resultCounts.dimension, "subject"), inJsonList(resultCounts.key, person.subjectKeys)),
    ),
    repository.update(
      companyClaims,
      { enrollmentId: null },
      inJsonList(companyClaims.enrollmentId, enrollmentIds),
    ),
    instance.delete(
      sequenceAddresses,
      and(
        eq(sequenceAddresses.enrollmentWorkspaceId, workspaceId),
        inJsonList(sequenceAddresses.enrollmentId, enrollmentIds),
      ),
    ),
    repository.delete(enrollments, inJsonList(enrollments.id, enrollmentIds)),
    // Meetings they booked (CR-158).
    repository.delete(
      meetings,
      or(inJsonList(meetings.contactId, contactIds), inJsonList(meetings.address, addresses)),
    ),
    repository.delete(angles, inJsonList(angles.contactId, contactIds)),
    repository.delete(angleReviews, inJsonList(angleReviews.contactId, contactIds)),
    repository.delete(
      accountCommitments,
      or(
        inJsonList(accountCommitments.contactId, contactIds),
        inJsonList(accountCommitments.toAddress, addresses),
        inJsonList(accountCommitments.threadId, threadIds),
      ),
    ),
    // Suggested commitments (CR-131): what was suggested from mail to them, kept or not.
    repository.delete(
      accountCommitmentSuggestions,
      or(
        inJsonList(accountCommitmentSuggestions.contactId, contactIds),
        inJsonList(accountCommitmentSuggestions.toAddress, addresses),
        inJsonList(accountCommitmentSuggestions.threadId, threadIds),
      ),
    ),
    repository.delete(
      accountRelationships,
      or(
        inJsonList(accountRelationships.contactId, contactIds),
        inJsonList(accountRelationships.relatedContactId, contactIds),
      ),
    ),
    // Introductions by name only (CR-128): the ones they made, and any that names them.
    repository.delete(
      accountIntroductions,
      or(
        inJsonList(accountIntroductions.introducedBy, contactIds),
        inJsonList(accountIntroductions.threadId, threadIds),
        // By name only at one of their companies: "Dana" elsewhere is someone else (CR-139).
        ...(person.companyIds.length === 0
          ? []
          : [
              and(
                inJsonList(accountIntroductions.nameKey, nameKeysOf(person.names)),
                inJsonList(accountIntroductions.companyId, person.companyIds),
              ),
            ]),
      ),
    ),
    repository.delete(
      attributeValues,
      and(
        eq(attributeValues.appliesTo, "contact"),
        inJsonList(attributeValues.entityId, contactIds),
      ),
    ),
    // The account history (CR-133): removals said to, about or by them, and their attributes' changes.
    repository.delete(
      accountHistory,
      or(
        inJsonList(accountHistory.contactId, contactIds),
        inJsonList(accountHistory.relatedContactId, contactIds),
        inJsonList(accountHistory.entityId, contactIds),
        inJsonList(accountHistory.toAddress, addresses),
        inJsonList(accountHistory.threadId, threadIds),
        // By name only at one of their companies: "Dana" elsewhere is someone else (CR-139).
        ...(person.companyIds.length === 0
          ? []
          : [
              and(
                inJsonList(accountHistory.nameKey, nameKeysOf(person.names)),
                inJsonList(accountHistory.companyId, person.companyIds),
              ),
            ]),
      ),
    ),
    ...(quotes.length === 0
      ? []
      : [
          repository.delete(evidence, containsAny(evidence.snippet, quotes)),
          // A site signal's quote is page code, but a tag can carry a name (CR-141).
          repository.delete(siteSignals, containsAny(siteSignals.snippet, quotes)),
        ]),
    repository.delete(
      contactEmails,
      or(
        inJsonList(contactEmails.contactId, contactIds),
        inJsonList(contactEmails.address, addresses),
      ),
    ),
    repository.delete(contacts, inJsonList(contacts.id, contactIds)),
    instance.delete(
      webhookRetries,
      and(
        eq(webhookRetries.deliveryWorkspaceId, workspaceId),
        inJsonList(webhookRetries.deliveryId, deliveryIds),
      ),
    ),
    repository.delete(webhookDeliveries, inJsonList(webhookDeliveries.id, deliveryIds)),
  ];
}
