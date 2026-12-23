/**
 * `@ce/core/templates` (F-024): template slot syntax and rendering, the
 * first-email content lint, signatures, and the stored shapes. Pure: the
 * send interface (`apps/api/src/features/send/`) renders with these.
 */
export { TEMPLATE_ERRORS } from "./errors.ts";
export {
  assertFirstEmailLint,
  countLinks,
  countWords,
  DEFAULT_LINT_LIMITS,
  lintFirstEmail,
  type LintIssue,
  type LintLimits,
  type LintResult,
} from "./lint.ts";
export {
  COMPANY_TAGS,
  COMPANY_TAG_PREFIX,
  customTagsSchema,
  customTagValues,
  emptySlots,
  isSignatureTemplate,
  mergeTagLevel,
  mergeTagValueSchema,
  renderBlock,
  SENDER_TAG_PREFIX,
  SENDER_TAGS,
  UNSUBSCRIBE_LINK_TAG,
  type CompanyTag,
  type CustomTag,
  type MergeTagLevel,
  type SenderTag,
} from "./merge-tags.ts";
export {
  renderTemplate,
  type RenderedText,
  type SlotValues,
  type TemplateText,
  type TemplateValues,
} from "./render.ts";
export {
  signatureTextSchema,
  templateInputSchema,
  TEMPLATE_PURPOSES,
  type TemplateInput,
  type TemplatePurpose,
} from "./schemas.ts";
export { SIGNATURE_SEPARATOR, withoutSignature, withSignature } from "./signature.ts";
export {
  isReadableTemplate,
  parseTemplate,
  SLOT_KINDS,
  SLOT_NAME_PATTERN,
  slotKey,
  slotsOf,
  type Slot,
  type SlotKind,
  type TemplatePart,
} from "./syntax.ts";
