/**
 * Prospect import and discovery (F-036): the workspace's companies and the
 * people at them (`companies`, `contacts`, `imports` tables), CSV and
 * domain-list imports with column mapping, normalised domains, dedupe
 * against the workspace and the suppression and do-not-contact lists
 * (`importing.ts`), and optional discovery providers that run only with the
 * workspace's own key once turned on (`discovery/`). The routes are in
 * `./http/`. For the features that follow:
 *
 * - research (T-048) and fit scoring (T-049) read companies and move their
 *   `status` on from `new`; contact finding (T-050) adds addresses;
 * - campaigns (T-053) add their do-not-contact domains with
 *   `doNotContactLists.define(...)` and enrol with `contactTimeZone`;
 * - the outreach filter knows imported people through `contactDirectory`
 *   and reply drafts read them through `contactSource` (both registered
 *   from the route registry).
 */
export {
  companyPage,
  companyWithPeople,
  findContact,
  type CompanyRow,
  type ContactRow,
} from "./companies.ts";
export { parseCsv, type CsvTable } from "./csv.ts";
export {
  discoverySection,
  DISCOVERY_PROVIDERS,
  type DiscoveryProvider,
} from "./discovery/section.ts";
export { discoveryFetch, setDiscoveryFetch } from "./discovery/network.ts";
export { createDoNotContactLists, doNotContactLists, type DoNotContactList } from "./dnc.ts";
export { IMPORT_ERRORS } from "./errors.ts";
export { guessMapping, IMPORT_FIELDS, type ColumnMapping, type ImportField } from "./fields.ts";
export { companyRoutes, discoveryRoutes, importRoutes } from "./http/index.ts";
export { previewImport, runImport, type ImportInput, type ImportPreview } from "./importing.ts";
export { contactDirectory, contactSource, contactTimeZone } from "./lookups.ts";
export { planImport, suppressedAmong } from "./plan.ts";
export { SKIP_REASONS, type SkipReason } from "./rows.ts";
