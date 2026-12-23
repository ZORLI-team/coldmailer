/**
 * Merge tags the sender fills once and every email uses (CR-164), written
 * like any other data slot:
 *
 * - `{{our_...}}`: the company's own details, one value for the workspace;
 * - `{{sender_...}}`: the details of the mailbox the email leaves from;
 * - `{{unsubscribe_link}}`: the recipient's own unsubscribe page, only in
 *   the footer, which the first-email lint does not read.
 *
 * The prefixes keep them apart from the prospect's facts: `{{company}}` is
 * the company written to, `{{our_company}}` the one writing.
 */
import { z } from "zod";
import {
  MERGE_TAG_NAME_MAX_CHARACTERS,
  MERGE_TAG_VALUE_MAX_CHARACTERS,
  MERGE_TAGS_MAX,
} from "../constants/index.ts";
import { AppError } from "../errors/index.ts";
import { TEMPLATE_ERRORS } from "./errors.ts";
import { renderTemplate, type SlotValues } from "./render.ts";
import { isReadableTemplate, SLOT_NAME_PATTERN, slotKey, slotsOf } from "./syntax.ts";

export const COMPANY_TAG_PREFIX = "our_";
export const SENDER_TAG_PREFIX = "sender_";
export const UNSUBSCRIBE_LINK_TAG = "unsubscribe_link";

/** The company's built-in tags. */
export const COMPANY_TAGS = Object.freeze([
  "our_company",
  "our_address",
  "our_email",
  "our_phone",
  "our_website",
] as const);
export type CompanyTag = (typeof COMPANY_TAGS)[number];

/** A mailbox's built-in tags. */
export const SENDER_TAGS = Object.freeze([
  "sender_name",
  "sender_email",
  "sender_title",
  "sender_phone",
  "sender_booking_link",
] as const);
export type SenderTag = (typeof SENDER_TAGS)[number];

export type MergeTagLevel = "company" | "mailbox";

/** Where a data slot's value is kept, or null for one the contact fills. */
export function mergeTagLevel(name: string): MergeTagLevel | null {
  if (name.startsWith(COMPANY_TAG_PREFIX)) return "company";
  if (name.startsWith(SENDER_TAG_PREFIX)) return "mailbox";
  return null;
}

/** A tag someone adds: its name without the prefix, and its value on one line. */
export interface CustomTag {
  readonly name: string;
  readonly value: string;
}

/** One line of plain text, or blank. */
export const mergeTagValueSchema = z
  .string()
  .trim()
  .max(MERGE_TAG_VALUE_MAX_CHARACTERS)
  .regex(/^[^\p{Cc}]*$/u, "one line of plain text");

/** The added tags of one level: names once each, and none that is built in. */
export function customTagsSchema(level: MergeTagLevel) {
  const prefix = level === "company" ? COMPANY_TAG_PREFIX : SENDER_TAG_PREFIX;
  const builtIn: readonly string[] = level === "company" ? COMPANY_TAGS : SENDER_TAGS;
  return z
    .array(
      z.strictObject({
        name: z
          .string()
          .trim()
          .max(MERGE_TAG_NAME_MAX_CHARACTERS)
          .regex(SLOT_NAME_PATTERN, "lower-case letters, digits and underscores")
          .refine((name) => !builtIn.includes(`${prefix}${name}`), "a built-in tag has this name"),
        value: mergeTagValueSchema.min(1),
      }),
    )
    .max(MERGE_TAGS_MAX)
    .refine(
      (tags) => new Set(tags.map((tag) => tag.name)).size === tags.length,
      "each tag has its own name",
    );
}

/** The added tags as slot values, under their prefixed names. */
export function customTagValues(level: MergeTagLevel, tags: readonly CustomTag[]): SlotValues {
  const prefix = level === "company" ? COMPANY_TAG_PREFIX : SENDER_TAG_PREFIX;
  return Object.fromEntries(tags.map((tag) => [`${prefix}${tag.name}`, tag.value]));
}

const isFilled = (values: SlotValues, name: string) => (values[name] ?? "").trim() !== "";

/** The required slots of `sources` that `values` leave empty, as a template names them. */
export function emptySlots(sources: readonly string[], values: SlotValues): string[] {
  return slotsOf(...sources.filter(isReadableTemplate))
    .filter((slot) => slot.required && (slot.kind === "ai" || !isFilled(values, slot.name)))
    .map(slotKey);
}

/**
 * A signature or footer with its tags filled. A line whose tags are all
 * optional and all empty is left out, so `Tel: {{sender_phone?}}` never
 * leaves a bare `Tel:`. Text saved before tags existed that does not read as
 * a template stays as it was written. Throws `template.merge_tag_empty`.
 */
export function renderBlock(source: string, values: SlotValues): string {
  if (!isReadableTemplate(source)) return source;
  const missing = emptySlots([source], values);
  if (missing.length > 0)
    throw new AppError(TEMPLATE_ERRORS.mergeTagEmpty, { details: { slots: missing } });
  const lines = source.split("\n");
  const parts = lines.every(isReadableTemplate) ? lines : [source];
  return parts
    .filter((part) => {
      const slots = slotsOf(part);
      return slots.length === 0 || slots.some((slot) => isFilled(values, slot.name));
    })
    .map((part) => renderTemplate({ subject: "", body: part }, { data: values }).text)
    .join("\n");
}

/** Whether a signature's text is plain, or uses only the company's and the mailbox's tags. */
export function isSignatureTemplate(source: string): boolean {
  return (
    isReadableTemplate(source) &&
    slotsOf(source).every((slot) => slot.kind === "data" && mergeTagLevel(slot.name) !== null)
  );
}
