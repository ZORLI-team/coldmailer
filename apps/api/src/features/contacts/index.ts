/**
 * Contact finding and verification (F-039): the people on a company's
 * saved pages who match the persona (at most MAX_CONTACTS_PER_COMPANY),
 * an address for each from the page or the domain's learned pattern, and
 * each address's checks (syntax, MX, the learned pattern, free mail) with
 * where it came from and when it was checked (`contact_emails`). The routes
 * are in `./http/`. For the features that follow:
 *
 * - research runs `findContactsInRun` as its `find contacts` step;
 * - campaigns (T-053) and the sequence engine ask `enrollableAddress`
 *   before an enrolment or send: valid only, or risky when the workspace
 *   accepts risk, no free mail by default, checked again when stale.
 */
export { contactSettingsOf, contactsResolver } from "./context.ts";
export {
  enrollableAddress,
  knownRefusal,
  recheckEmail,
  REFUSAL_REASONS,
  type EnrollVerdict,
  type GateContext,
  type RefusalReason,
} from "./enrollable.ts";
export { CONTACT_ERRORS } from "./errors.ts";
export { findContacts, type FindContext, type FindInput, type FindSummary } from "./find/find.ts";
export { contactRoutes } from "./http/index.ts";
export { contactsFetch, setContactsFetch } from "./network.ts";
export { contactFindingSection, type ContactFindingSettings } from "./section.ts";
export { knownRank, targetsOf, type PersonaTargets } from "./find/titles.ts";
export { findContactsInRun } from "./research-step.ts";
export { emailRowOf, type ContactEmailRow } from "./store.ts";
