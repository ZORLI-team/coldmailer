/**
 * The values of the merge tags (CR-164), read when an email is made, so a
 * change in Company details or in a mailbox's sender details is used from
 * the next email on, in sequences already running too.
 */
import type { Id } from "@ce/core/ids";
import {
  customTagValues,
  mergeTagLevel,
  renderBlock,
  slotsOf,
  isReadableTemplate,
  type SlotValues,
} from "@ce/core/templates";
import { isAppError } from "@ce/core/errors";
import {
  inJsonList,
  mailboxes,
  mailboxSenderDetails,
  settings,
  type Row,
  type ScopedRepository,
} from "@ce/db";
import { complianceFooterSection } from "../sequences/settings.ts";
import { companyDetailsSection } from "./settings.ts";

export type SenderDetailsRow = Row<typeof mailboxSenderDetails>;

/** The address, with any company tag in it filled; null when it cannot be. */
function addressOf(postalAddress: string, values: SlotValues): string | null {
  try {
    return renderBlock(postalAddress, values);
  } catch (error) {
    if (isAppError(error)) return null;
    throw error;
  }
}

/** Every `{{our_...}}` value of the workspace. */
export async function companyTagValues(repository: ScopedRepository): Promise<SlotValues> {
  const rows = await repository.select(settings, {
    where: inJsonList(settings.section, [companyDetailsSection.key, complianceFooterSection.key]),
  });
  const saved = (key: string) => rows.find((row) => row.section === key)?.value;
  const details =
    companyDetailsSection.schema.safeParse(saved(companyDetailsSection.key)).data ??
    companyDetailsSection.defaults;
  const footer =
    complianceFooterSection.schema.safeParse(saved(complianceFooterSection.key)).data ??
    complianceFooterSection.defaults;
  const values: SlotValues = {
    ...customTagValues("company", details.tags),
    our_company: details.name,
    our_email: details.email,
    our_phone: details.phone,
    our_website: details.website,
  };
  return { ...values, our_address: addressOf(footer.postalAddress, values) };
}

/** Every `{{sender_...}}` value of each mailbox, by its id. */
export async function senderTagValues(
  repository: ScopedRepository,
  mailboxIds: readonly string[],
): Promise<Map<string, SlotValues>> {
  const [rows, details] = await Promise.all([
    repository.select(mailboxes, { where: inJsonList(mailboxes.id, mailboxIds) }),
    repository.select(mailboxSenderDetails, {
      where: inJsonList(mailboxSenderDetails.mailboxId, mailboxIds),
    }),
  ]);
  const detailsOf = new Map(details.map((row) => [row.mailboxId, row]));
  return new Map(
    rows.map((mailbox) => {
      const saved = detailsOf.get(mailbox.id);
      return [
        mailbox.id,
        {
          ...customTagValues("mailbox", saved?.tags ?? []),
          sender_name: saved?.name ?? mailbox.displayName,
          sender_email: mailbox.address,
          sender_title: saved?.title ?? null,
          sender_phone: saved?.phone ?? null,
          sender_booking_link: saved?.bookingLink ?? null,
        },
      ];
    }),
  );
}

/** Whether any of the texts uses a company or mailbox tag. */
export function usesMergeTags(texts: readonly string[]): boolean {
  return slotsOf(...texts.filter(isReadableTemplate)).some(
    (slot) => slot.kind === "data" && mergeTagLevel(slot.name) !== null,
  );
}

/** The values an email from `mailboxId` uses; none are read when no text has such a tag. */
export async function mergeTagValues(
  repository: ScopedRepository,
  mailboxId: Id<"mbx">,
  texts: readonly string[],
): Promise<SlotValues> {
  if (!usesMergeTags(texts)) return {};
  const [company, senders] = await Promise.all([
    companyTagValues(repository),
    senderTagValues(repository, [mailboxId]),
  ]);
  return { ...company, ...senders.get(mailboxId) };
}

/** `values` with the filled ones of `over` in their place. */
export function overlaid(values: SlotValues, over: SlotValues): SlotValues {
  const filled = Object.entries(over).filter(([, value]) => (value ?? "").trim() !== "");
  return { ...values, ...Object.fromEntries(filled) };
}
