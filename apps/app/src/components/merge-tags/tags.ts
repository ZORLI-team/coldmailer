/**
 * The merge tags the sender fills once (CR-164), named as the API's
 * templates name them (their types hold these to `@ce/core/templates`; the
 * app does not load the template engine): `{{our_...}}` for the company
 * and `{{sender_...}}` for the mailbox an email leaves from.
 */
import { MERGE_TAG_NAME_MAX_CHARACTERS } from "@ce/core/constants";
import type { CompanyTag, SenderTag } from "@ce/core/templates";
import type { MergeTagWord } from "./messages.ts";

export type TagLevel = "company" | "mailbox";

export interface CustomTag {
  readonly name: string;
  readonly value: string;
}

export const TAG_PREFIX: Readonly<Record<TagLevel, string>> = {
  company: "our_",
  mailbox: "sender_",
};

const COMPANY = {
  our_company: true,
  our_address: true,
  our_email: true,
  our_phone: true,
  our_website: true,
} satisfies Record<CompanyTag, true>;

const SENDER = {
  sender_name: true,
  sender_email: true,
  sender_title: true,
  sender_phone: true,
  sender_booking_link: true,
} satisfies Record<SenderTag, true>;

export const BUILT_IN_TAGS: Readonly<Record<TagLevel, readonly string[]>> = {
  company: Object.keys(COMPANY),
  mailbox: Object.keys(SENDER),
};

/** Works in a footer's opt-out line only. */
export const UNSUBSCRIBE_LINK = "unsubscribe_link";

/** A tag as a template writes it. */
export function tagToken(name: string, optional = false): string {
  return `{{${name}${optional ? "?" : ""}}}`;
}

/** Whether a slot is the sender's to fill, so nobody types it for a contact. */
export function isMergeTag(name: string): boolean {
  return Object.values(TAG_PREFIX).some((prefix) => name.startsWith(prefix));
}

/** The names a person may pick at a level: the built-in ones, then their own. */
export function tagNames(level: TagLevel, custom: readonly { readonly name: string }[]): string[] {
  return [
    ...new Set([
      ...BUILT_IN_TAGS[level],
      ...custom.map((tag) => `${TAG_PREFIX[level]}${tag.name}`),
    ]),
  ];
}

/** What someone types as a name, as a tag spells it: "VAT number" is `vat_number`. */
export function tagName(typed: string): string {
  return typed
    .toLowerCase()
    .replace(/[\s-]+/g, "_")
    .replace(/[^a-z0-9_]/g, "")
    .slice(0, MERGE_TAG_NAME_MAX_CHARACTERS);
}

/** The rows to save: those with nothing in them are left out. */
export function filledTags(tags: readonly CustomTag[]): CustomTag[] {
  return tags
    .map((tag) => ({ name: tag.name, value: tag.value.trim() }))
    .filter((tag) => tag.name !== "" || tag.value !== "");
}

/** What is wrong with a row, or null. */
export function tagProblem(
  level: TagLevel,
  tags: readonly CustomTag[],
  index: number,
): MergeTagWord | null {
  const tag = tags[index];
  if (tag === undefined || (tag.name === "" && tag.value.trim() === "")) return null;
  if (BUILT_IN_TAGS[level].includes(`${TAG_PREFIX[level]}${tag.name}`))
    return "custom.problem.builtIn";
  if (tag.name !== "" && !/^[a-z]/.test(tag.name)) return "custom.problem.name";
  if (tag.name !== "" && tags.findIndex((each) => each.name === tag.name) !== index)
    return "custom.problem.twice";
  return tag.name === "" || tag.value.trim() === "" ? "custom.problem.incomplete" : null;
}

export function tagsReady(level: TagLevel, tags: readonly CustomTag[]): boolean {
  return tags.every((_, index) => tagProblem(level, tags, index) === null);
}
