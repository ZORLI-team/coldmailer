/**
 * What a test email says (CR-163), for a test to yourself and a placement
 * test (CR-252): a short check of the mailbox, or one email of a sequence
 * with its slots filled. With a contact, the slots take that contact's own
 * values and their first email's text; without one, sample values, and a
 * slot only research can fill shows its name in brackets.
 */
import { BRAND } from "@ce/brand";
import { AppError } from "@ce/core/errors";
import { companies, contacts, eq, type CampaignFooter } from "@ce/db";
import { dataValuesOf } from "../angles/index.ts";
import { namedWhenEmpty, type ShownValues, type SlotTexts } from "../merge-tags/named.ts";
import { reviewableAngle, slotTextsOf } from "../review/index.ts";
import type { SendContext } from "../send/index.ts";
import { sequenceDefinition, workspaceFooter } from "../sequences/index.ts";
import type { Member } from "./access.ts";
import { MAILBOX_TOOL_ERRORS } from "./errors.ts";

export interface TestContentInput {
  /** The sequence to take an email from, and which (1 is the first); none sends the mailbox check. */
  readonly sequenceId?: string | undefined;
  readonly position?: number | undefined;
  /** Whose values fill the slots; sample values when left out. */
  readonly contactId?: string | undefined;
}

const SAMPLE: ShownValues = Object.freeze({
  data: dataValuesOf({
    contact: { name: "Alex Sample", firstName: "Alex" },
    company: { name: "Sample Company", domain: "company.example" },
  }),
  ai: {},
});

/** The contact's own values, and the text of their first email's AI slots. */
async function valuesOf(
  context: SendContext,
  member: Member,
  contactId: string,
): Promise<ShownValues> {
  const { db } = context.runtime;
  // Answers 404 for a contact whose persona the member may not see, or that has no first email.
  const angle = await reviewableAngle(db, member, contactId);
  const workspace = db.forWorkspace(member.workspaceId);
  const [[contact], [company]] = await Promise.all([
    workspace.select(contacts, { where: eq(contacts.id, contactId), limit: 1 }),
    workspace.select(companies, { where: eq(companies.id, angle.companyId), limit: 1 }),
  ]);
  return {
    data: dataValuesOf({
      contact: { name: contact?.name ?? null, firstName: contact?.firstName ?? null },
      company: { name: company?.name ?? null, domain: company?.domain ?? "" },
    }),
    ai: slotTextsOf(angle),
  };
}

export interface TestContent {
  readonly subject: string;
  readonly body: string;
  readonly values: { data: SlotTexts; ai: SlotTexts };
  readonly footer: CampaignFooter | null;
  /** A sequence's first email, which must pass the content lint. */
  readonly firstEmail: boolean;
}

export async function contentOf(
  context: SendContext,
  member: Member,
  input: TestContentInput,
  from: string,
): Promise<TestContent> {
  if (input.sequenceId === undefined)
    return {
      subject: `${BRAND.name} can send from this mailbox`,
      body: `This is a test you asked for. It was sent from ${from}, so this mailbox is connected and can send.\n\nIf you saved a signature, it is below, as your emails will show it.`,
      values: { data: {}, ai: {} },
      footer: null,
      firstEmail: false,
    };
  const { steps } = await sequenceDefinition(context.runtime, member.workspaceId, input.sequenceId);
  const position = input.position ?? 1;
  const step = steps[position - 1];
  if (step === undefined)
    throw new AppError(MAILBOX_TOOL_ERRORS.noStep, {
      details: { position, emails: steps.length },
    });
  const first = steps[0]?.subject ?? "";
  const subject = position === 1 ? first : `Re: ${first}`;
  const values =
    input.contactId === undefined ? SAMPLE : await valuesOf(context, member, input.contactId);
  return {
    subject,
    body: step.body,
    values: namedWhenEmpty(
      [subject, step.body],
      values,
      (name) => `[${name}: written for each contact]`,
    ),
    footer: await workspaceFooter(context.runtime, context.logger, member.workspaceId),
    firstEmail: position === 1,
  };
}
