/**
 * The company directory (CR-195): a built-in list of companies to find
 * prospects in, made from open data by `scripts/company-directory.mjs` and
 * kept in the instance's own R2 bucket. Nothing outside is called. What a
 * person or agent picks goes through the normal import, as source
 * `discovery`.
 */
export { companyDirectoryRoutes } from "./http/routes.ts";
export { DIRECTORY_ERRORS } from "./errors.ts";
