/**
 * Who counts as known for the outreach filter (AC-F025-1, docs/REFERENCE.md):
 * mail that is not in a thread the workspace started is stored only when its
 * sender is a known contact or writes from a known company's domain.
 *
 * The inbound sync knows one kind itself: an address that takes part in one
 * of the workspace's threads (someone it wrote to, or who was copied in).
 * Contacts and companies are kept by later features (prospects T-047,
 * campaigns and companies T-053), which add a lookup here with
 * `outreachDirectory.define(...)`; the first lookup that knows the address
 * names the contact and company the new thread is linked to.
 */
import type { Id } from "@ce/core/ids";
import { eq, threadParticipants, threads, type ScopedRepository } from "@ce/db";

export interface KnownParty {
  readonly contactId: Id<"ct"> | null;
  readonly companyId: Id<"co"> | null;
}

export interface DirectoryLookup {
  /** Stable name, such as `contacts`. */
  readonly name: string;
  /** The contact or company the address (lower case) belongs to in the workspace, or null. */
  find(workspace: ScopedRepository, address: string): Promise<KnownParty | null>;
}

export interface OutreachDirectory {
  /** Adds a lookup; answers a function that removes it again. */
  define(lookup: DirectoryLookup): () => void;
  find(workspace: ScopedRepository, address: string): Promise<KnownParty | null>;
}

export function createOutreachDirectory(): OutreachDirectory {
  const lookups = new Map<string, DirectoryLookup>();
  return Object.freeze({
    define(lookup: DirectoryLookup) {
      lookups.set(lookup.name, lookup);
      return () => {
        if (lookups.get(lookup.name) === lookup) lookups.delete(lookup.name);
      };
    },
    async find(workspace: ScopedRepository, address: string) {
      for (const lookup of lookups.values()) {
        const known = await lookup.find(workspace, address);
        if (known !== null) return known;
      }
      return null;
    },
  });
}

/** Where the outreach filter looks up contacts and company domains. Later features add theirs. */
export const outreachDirectory = createOutreachDirectory();

/** The thread participants lookup: an address in one of the workspace's threads. */
export async function participantOf(
  workspace: ScopedRepository,
  address: string,
): Promise<KnownParty | null> {
  const [participant] = await workspace.select(threadParticipants, {
    where: eq(threadParticipants.address, address),
    limit: 1,
  });
  if (participant === undefined) return null;
  const [thread] = await workspace.select(threads, {
    where: eq(threads.id, participant.threadId),
    limit: 1,
  });
  return {
    contactId: (thread?.contactId ?? null) as Id<"ct"> | null,
    companyId: (thread?.companyId ?? null) as Id<"co"> | null,
  };
}

/** Known through the workspace's threads, else through the registered lookups; null when unknown. */
export async function knownParty(
  workspace: ScopedRepository,
  address: string,
  directory: OutreachDirectory = outreachDirectory,
): Promise<KnownParty | null> {
  return (await directory.find(workspace, address)) ?? (await participantOf(workspace, address));
}
