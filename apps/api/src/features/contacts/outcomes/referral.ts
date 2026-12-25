/**
 * Saving the person a reply says to write to instead (CR-139, CR-190). Who
 * they are comes from the agent that read the reply, else from the names
 * the fixed rules kept from the same message (`account_introductions`), as
 * when a person picks the label. With an address, it is stored unchecked
 * and checked like any other before anyone is enrolled; with only a name,
 * the contact has none yet, and one is made or asked for as for everybody
 * else without one (CR-172). Nobody is written to from here: the person
 * waits with the company's other new people for a first email in Review.
 *
 * Someone the company already has is not added again, and neither is an
 * address that must not be written to.
 */
import type { Id } from "@ce/core/ids";
import {
  accountIntroductions,
  accountRelationships,
  contactEmails,
  contacts,
  eq,
  triageResults,
  type Row,
  type ScopedQuery,
  type ScopedRepository,
} from "@ce/db";
import type { HandlerContext } from "../../../events/registry.ts";
import type { EventRuntime } from "../../../events/runtime.ts";
import { linkPendingIntroductions, nameKeyOf } from "../../accounts/introductions.ts";
import { isSuppressed } from "../../suppression/index.ts";
import { emailRowOf } from "../store.ts";

export const REFERRAL_ACTOR = "triage";

const NO_CHECKS = {
  syntax: true,
  mx: "skipped",
  pattern: "none",
  freeMail: false,
  verifier: null,
} as const;

export interface ReferralReply {
  readonly messageId: Id<"msg">;
  readonly threadId: Id<"thr">;
  readonly mailboxId: Id<"mbx">;
  readonly contactId: Id<"ct"> | null;
  readonly companyId: Id<"co"> | null;
}

type Contact = Row<typeof contacts>;

interface Referred {
  readonly name: string | null;
  readonly address: string | null;
}

const isAddress = (text: string) => /^[^@\s]+@[^@\s]+$/.test(text);

async function referredBy(repository: ScopedRepository, messageId: string): Promise<Referred[]> {
  const [row] = await repository.select(triageResults, {
    where: eq(triageResults.messageId, messageId),
    limit: 1,
  });
  const name = row?.details?.referral?.name?.trim() || null;
  const email = row?.details?.referral?.email?.trim().toLowerCase() ?? "";
  const address = isAddress(email) ? email : null;
  if (name !== null || address !== null) return [{ name, address }];
  const kept = await repository.select(accountIntroductions, {
    where: eq(accountIntroductions.messageId, messageId),
  });
  return kept.map((introduction) => ({ name: introduction.name, address: null }));
}

/** Whether both names can be one person's: the same, or a first name alone and a full name with it. */
function sameName(one: string, other: string): boolean {
  const [a, b] = [nameKeyOf(one), nameKeyOf(other)];
  if (a === b) return true;
  return (!a.includes(" ") || !b.includes(" ")) && a.split(" ")[0] === b.split(" ")[0];
}

function introduced(repository: ScopedRepository, id: string, personId: string, by: ReferralReply) {
  if (by.contactId === null || by.companyId === null || by.contactId === personId) return [];
  return [
    repository.insert(
      accountRelationships,
      {
        id,
        companyId: by.companyId,
        kind: "introduced_by",
        contactId: personId,
        relatedContactId: by.contactId,
        threadId: by.threadId,
        mailboxId: by.mailboxId,
        source: "extracted",
        changedBy: "system",
      },
      { ignoreConflicts: true },
    ),
  ];
}

/** The writes that save the people the reply names at its company. */
export async function savedReferral(
  context: Pick<HandlerContext, "repository" | "now">,
  deps: { runtime(): Promise<EventRuntime> },
  reply: ReferralReply,
): Promise<ScopedQuery<unknown>[]> {
  const { repository } = context;
  const { companyId } = reply;
  if (companyId === null) return [];
  const referred = await referredBy(repository, reply.messageId);
  if (referred.length === 0) return [];
  const runtime = await deps.runtime();
  const people = await repository.select(contacts, { where: eq(contacts.companyId, companyId) });
  const writes: ScopedQuery<unknown>[] = [];
  const added: Pick<Contact, "id" | "companyId" | "name" | "firstName">[] = [];
  for (const { name, address } of referred) {
    if (address !== null && (await isSuppressed(runtime.db, address))) continue;
    const [owner] =
      address === null
        ? []
        : await repository.select(contacts, { where: eq(contacts.email, address), limit: 1 });
    const known =
      owner ??
      people.find(
        (person) =>
          name !== null &&
          person.name !== null &&
          sameName(person.name, name) &&
          // Two addresses are two people.
          (address === null || person.email === null),
      );
    const id = known?.id ?? runtime.newId("ct");
    const firstName = name?.split(/\s+/)[0] ?? null;
    if (known === undefined) {
      added.push({ id, companyId, name, firstName });
      writes.push(
        repository.insert(contacts, {
          id,
          companyId,
          email: address,
          name,
          firstName,
          title: null,
          timeZone: null,
          status: "new",
          importId: null,
          addedBy: REFERRAL_ACTOR,
        }),
      );
    } else {
      const learned = {
        ...(known.email === null && address !== null ? { email: address } : {}),
        ...(known.name === null && name !== null ? { name, firstName } : {}),
      };
      if (Object.keys(learned).length > 0)
        writes.push(repository.update(contacts, learned, eq(contacts.id, id)));
    }
    if (address !== null && (await emailRowOf(repository, address)) === null)
      writes.push(
        repository.insert(contactEmails, {
          address,
          contactId: id,
          companyId: known?.companyId ?? companyId,
          domain: address.slice(address.lastIndexOf("@") + 1),
          source: "referral",
          // Who suggested them: the contact who replied, else the reply itself.
          sourceDetail: reply.contactId ?? reply.messageId,
          pattern: null,
          status: "unchecked",
          reason: "referred",
          checks: NO_CHECKS,
          foundAt: context.now(),
          // Never checked: the address is checked before anyone enrols them.
          checkedAt: 0,
          runId: null,
        }),
      );
    if ((known?.companyId ?? companyId) === companyId)
      writes.push(...introduced(repository, runtime.newId("rel"), id, reply));
  }
  return [...writes, ...(await linkPendingIntroductions(repository, [companyId], added))];
}
