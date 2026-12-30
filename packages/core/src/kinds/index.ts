/**
 * `@ce/core/kinds`: the closed lists that more than one package names
 * (CR-207): the tables hold them, the routes take them and the app offers
 * them. A list only one feature uses stays in that feature.
 */

/** What was said to a company that has to be kept (CR-124). */
export const COMMITMENT_KINDS = Object.freeze([
  "price",
  "discount",
  "term",
  "promise",
  "next_step",
] as const);
export type CommitmentKind = (typeof COMMITMENT_KINDS)[number];

/** Whether a mailbox's mail or a person recorded something about a company. */
export const ACCOUNT_SOURCES = Object.freeze(["extracted", "manual"] as const);
export type AccountSource = (typeof ACCOUNT_SOURCES)[number];

export const RELATIONSHIP_KINDS = Object.freeze(["introduced_by", "reports_to"] as const);
export type RelationshipKind = (typeof RELATIONSHIP_KINDS)[number];

/** What an attribute can be set on (CR-127). */
export const ATTRIBUTE_TARGETS = Object.freeze(["company", "contact", "member"] as const);
export type AttributeTarget = (typeof ATTRIBUTE_TARGETS)[number];

export const ATTRIBUTE_VALUE_TYPES = Object.freeze([
  "text",
  "number",
  "yes_no",
  "choice",
  "link",
] as const);
export type AttributeValueType = (typeof ATTRIBUTE_VALUE_TYPES)[number];

/** The scheduling tools a workspace can connect (CR-158). */
export const SCHEDULING_PROVIDERS = Object.freeze(["calcom", "calendly"] as const);
export type SchedulingProviderId = (typeof SCHEDULING_PROVIDERS)[number];

/** What can be archived and restored (CR-123). */
export const ARCHIVABLE_KINDS = Object.freeze(["offer", "persona", "sequence", "company"] as const);
export type ArchivableKind = (typeof ARCHIVABLE_KINDS)[number];

/** The ready-made goals of outreach (CR-254); a workspace adds its own (CR-255). A key never changes meaning. */
export const OFFER_GOALS = Object.freeze([
  "sell",
  "partner",
  "mention",
  "collaborate",
  "affiliate",
] as const);
export type OfferGoal = (typeof OFFER_GOALS)[number];

/** Where a win stands (CR-255): not true yet, true, true once and no longer, or taken back by a person. */
export const WIN_STATUSES = Object.freeze(["waiting", "won", "lost", "undone"] as const);
export type WinStatus = (typeof WIN_STATUSES)[number];

/**
 * Why someone an agent named was not saved as a contact (CR-257): no name to
 * read, a job the persona does not look for, no place left at the company,
 * or an address another person has.
 */
export const NOT_SAVED_REASONS = Object.freeze([
  "no_name",
  "other_role",
  "company_full",
  "address_in_use",
] as const);
export type NotSavedReason = (typeof NOT_SAVED_REASONS)[number];
