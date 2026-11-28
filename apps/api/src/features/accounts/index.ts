/**
 * Account memory (CR-124): one company per business domain, and what the
 * workspace has told each company, shared by everyone who may see it.
 *
 * - the outreach filter's `company_domains` lookup (`companyDomainDirectory`)
 *   links a new thread with anyone at a known company's domain;
 * - `accountLinker` (on `thread.matched`) makes the company from the domain
 *   when there is none, adds contacts and introductions, and reads
 *   commitments from what we send;
 * - `accountSource` fills the drafting context's account layer;
 * - `accountRoutes` read and change the account under
 *   `/v1/companies/{id}/account`.
 */
export { companyDomainDirectory, nameFromDomain } from "./directory.ts";
export { ACCOUNT_ERRORS } from "./errors.ts";
export {
  ACCOUNT_HANDLERS,
  accountLinker,
  commitmentSuggester,
  introductionLinker,
} from "./handlers.ts";
export { linkPendingIntroductions } from "./introductions.ts";
export { accountRoutes } from "./http/index.ts";
export { commitmentsIn, discountsIn, pricesIn, termsIn } from "./parse.ts";
export { accountSource } from "./source.ts";
