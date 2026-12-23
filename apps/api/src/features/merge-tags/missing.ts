/**
 * The merge tags some emails need that have no value yet (CR-164): asked
 * before a campaign launches and before a contact is approved into a
 * sequence, so an email is not held back when its turn comes.
 */
import type { Id } from "@ce/core/ids";
import {
  emptySlots,
  mergeTagLevel,
  UNSUBSCRIBE_LINK_TAG,
  type SlotValues,
} from "@ce/core/templates";
import { inJsonList, signatures, type CampaignFooter, type ScopedRepository } from "@ce/db";
import { ownerKeyOf } from "../send/library.ts";
import { companyTagValues, senderTagValues, usesMergeTags } from "./values.ts";

export interface EmailTexts {
  /** The mailboxes the emails may leave from. */
  readonly mailboxIds: readonly string[];
  /** Subjects and bodies: only their company, mailbox and unsubscribe tags are looked at. */
  readonly emails: readonly string[];
  readonly footer: CampaignFooter | null;
}

export interface MissingTags {
  /** The mailbox that lacks them, or null for the company's. */
  readonly mailboxId: string | null;
  readonly tags: readonly string[];
}

/** Whether a slot of an email is the sender's to fill; `{{unsubscribe_link}}` works only in a footer. */
export function isSenderSlot(name: string): boolean {
  return mergeTagLevel(name) !== null || name === UNSUBSCRIBE_LINK_TAG;
}

async function signatureTexts(repository: ScopedRepository, ids: readonly string[]) {
  const rows = await repository.select(signatures, {
    where: inJsonList(
      signatures.ownerKey,
      ids.map((id) => ownerKeyOf(id as Id<"mbx">, null)),
    ),
  });
  return new Map(rows.map((row) => [row.mailboxId, row.text]));
}

export async function missingMergeTags(
  repository: ScopedRepository,
  texts: EmailTexts,
): Promise<MissingTags[]> {
  const { mailboxIds, emails, footer } = texts;
  const signed = await signatureTexts(repository, mailboxIds);
  const footers = footer === null ? [] : [footer.optOutLine, footer.postalAddress];
  const all = [...emails, ...footers, ...signed.values()];
  const reads = usesMergeTags(all);
  const company = reads ? await companyTagValues(repository) : {};
  const senders = reads
    ? await senderTagValues(repository, mailboxIds)
    : new Map<string, SlotValues>();

  const lacking = (values: SlotValues, signature: string) => [
    ...emptySlots(emails, values).filter(isSenderSlot),
    ...emptySlots(footers, { ...values, [UNSUBSCRIBE_LINK_TAG]: "link" }),
    ...emptySlots([signature], values),
  ];
  const ofMailbox = (tag: string) => mergeTagLevel(tag) === "mailbox";
  const shared = new Set(lacking(company, "").filter((tag) => !ofMailbox(tag)));
  const found: MissingTags[] = [];
  for (const mailboxId of mailboxIds) {
    const values = { ...company, ...senders.get(mailboxId) };
    const tags = new Set<string>();
    for (const tag of lacking(values, signed.get(mailboxId) ?? ""))
      (ofMailbox(tag) ? tags : shared).add(tag);
    if (tags.size > 0) found.push({ mailboxId, tags: [...tags] });
  }
  return shared.size === 0 ? found : [{ mailboxId: null, tags: [...shared] }, ...found];
}
