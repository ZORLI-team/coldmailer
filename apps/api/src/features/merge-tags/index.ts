/**
 * Merge tags the sender fills once (CR-164): the company's (`{{our_...}}`,
 * the `company_details` settings section, with the postal address from
 * `compliance_footer`) and each mailbox's (`{{sender_...}}`). `compose` reads
 * them for every email, reply, footer and signature; launch checks and
 * approvals ask `missingMergeTags` first.
 */
import type { ApiRoute } from "../../http/registry.ts";
import { listSenderDetailsRoute, saveSenderDetailsRoute } from "./http/routes.ts";

export { MERGE_TAG_ERRORS } from "./errors.ts";
export { companyDetailsSection } from "./settings.ts";

export const senderDetailsRoutes: readonly ApiRoute[] = [
  listSenderDetailsRoute,
  saveSenderDetailsRoute,
];
