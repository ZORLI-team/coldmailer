/** Why an import leaves a row, or its person, out (AC-F036-1). */
export const SKIP_REASONS = [
  "missing_domain",
  "invalid_domain",
  "personal_email_domain",
  "value_too_long",
  "invalid_email",
  "invalid_time_zone",
  "duplicate_in_file",
  "already_in_workspace",
  "suppressed",
  "do_not_contact",
  "company_archived",
  "value_does_not_fit",
] as const;
export type SkipReason = (typeof SKIP_REASONS)[number];
