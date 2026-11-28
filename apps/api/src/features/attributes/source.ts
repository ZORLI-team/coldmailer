/**
 * The attributes layer of a reply draft (CR-127): the values set on the
 * prospect's company, on the contact written to, and on the sending member
 * (who connected the mailbox the reply goes from), each with its title, key
 * and what it means. Archived attributes are left out. At most
 * DRAFT_ATTRIBUTES_MAX, the company's first, then the contact's, then the
 * sender's; none set answers no layer. The first-touch writer reads the
 * same layer (CR-128, `attributesLayerOf`).
 */
import { DRAFT_ATTRIBUTES_MAX } from "@ce/core/constants";
import { eq, mailboxes, type ScopedRepository } from "@ce/db";
import type { SourceAnswers, SourceRequest } from "../drafting/index.ts";
import { valuesOf, type AttributeWithValue } from "./values.ts";
import { valueText } from "./validate.ts";

type Layer = SourceAnswers["attributes"];
type Item = Layer["company"][number];

/** The records whose attributes a draft reads; null for one it has not. */
export interface AttributeRecords {
  readonly companyId: string | null;
  readonly contactId: string | null;
  /** The sending member's user id. */
  readonly memberId: string | null;
}

function items(values: readonly AttributeWithValue[] | undefined): Item[] {
  return (values ?? []).flatMap(({ definition, value }) =>
    value === null
      ? []
      : [
          {
            key: definition.key,
            title: definition.title,
            description: definition.description,
            value: valueText(value.value),
          },
        ],
  );
}

async function senderOf(request: SourceRequest): Promise<string | null> {
  const [mailbox] = await request.repository.select(mailboxes, {
    where: eq(mailboxes.id, request.mailboxId),
    limit: 1,
  });
  return mailbox?.connectedBy ?? null;
}

/** The attributes set on the company, the contact and the member, in that order; null when none is. */
export async function attributesLayerOf(
  repository: ScopedRepository,
  records: AttributeRecords,
): Promise<Layer | null> {
  const { companyId, contactId, memberId } = records;
  const [company, contact, member] = await Promise.all([
    companyId === null ? null : valuesOf(repository, "company", [companyId]),
    contactId === null ? null : valuesOf(repository, "contact", [contactId]),
    memberId === null ? null : valuesOf(repository, "member", [memberId]),
  ]);
  let room: number = DRAFT_ATTRIBUTES_MAX;
  const take = (list: Item[]) => {
    const kept = list.slice(0, Math.max(room, 0));
    room -= kept.length;
    return kept;
  };
  const layer = {
    company: take(items(companyId === null ? undefined : company?.get(companyId))),
    contact: take(items(contactId === null ? undefined : contact?.get(contactId))),
    sender: take(items(memberId === null ? undefined : member?.get(memberId))),
  };
  return layer.company.length + layer.contact.length + layer.sender.length === 0 ? null : layer;
}

export async function attributeSource(request: SourceRequest): Promise<Layer | null> {
  return await attributesLayerOf(request.repository, {
    companyId: request.companyId,
    contactId: request.contactId,
    memberId: await senderOf(request),
  });
}
