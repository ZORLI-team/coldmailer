/**
 * The attributes layer of a reply draft (CR-127): the values set on the
 * prospect's company, on the contact written to, and on the sending member
 * (who connected the mailbox the reply goes from), each with its title, key
 * and what it means. Archived attributes are left out. At most
 * DRAFT_ATTRIBUTES_MAX, the company's first, then the contact's, then the
 * sender's; none set answers no layer.
 */
import { DRAFT_ATTRIBUTES_MAX } from "@ce/core/constants";
import { eq, mailboxes } from "@ce/db";
import type { SourceAnswers, SourceRequest } from "../drafting/index.ts";
import { valuesOf, type AttributeWithValue } from "./values.ts";
import { valueText } from "./validate.ts";

type Item = SourceAnswers["attributes"]["company"][number];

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

export async function attributeSource(
  request: SourceRequest,
): Promise<SourceAnswers["attributes"] | null> {
  const { repository, companyId, contactId } = request;
  const sender = await senderOf(request);
  const [company, contact, member] = await Promise.all([
    companyId === null ? null : valuesOf(repository, "company", [companyId]),
    contactId === null ? null : valuesOf(repository, "contact", [contactId]),
    sender === null ? null : valuesOf(repository, "member", [sender]),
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
    sender: take(items(sender === null ? undefined : member?.get(sender))),
  };
  return layer.company.length + layer.contact.length + layer.sender.length === 0 ? null : layer;
}
