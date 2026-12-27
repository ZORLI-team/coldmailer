// @ts-check
/**
 * The API's `wrangler.self-host.jsonc`, written during a Cloudflare build
 * (CR-162). A copy whose repository is public does not commit that file, so
 * the build makes it from the database and KV ids kept in the build's
 * variables. The names, queues and bindings come from `wrangler.jsonc`, the
 * same way scripts/setup-cloudflare.mjs writes them.
 */
import { resourcePlan, selfHostApiConfig } from "./config.mjs";

/** @typedef {import("./config.mjs").WranglerConfig} WranglerConfig */

/** The prefix Workers Builds needs: it must match the Worker's name in `wrangler.jsonc`. */
export const BUILD_PREFIX = "zorli";
/** The only branch whose build may migrate and deploy the production database. */
export const PRODUCTION_BRANCH = "main";

/** Build variable, its resource kind and the shape of a real id. */
const ID_VARIABLES = /** @type {const} */ ([
  {
    variable: "SELF_HOST_D1_ID",
    kind: "d1",
    label: "D1 database",
    shape: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
  },
  { variable: "SELF_HOST_KV_ID", kind: "kv", label: "KV namespace", shape: /^[0-9a-f]{32}$/ },
]);

/** Optional: the cloud region nearest the database, where the API then runs (CR-242). */
const REGION_VARIABLE = "SELF_HOST_REGION";
const REGION_SHAPE = /^(aws|gcp|azure):[a-z0-9-]+$/;

/** @param {string | undefined} given */
function placementIn(given) {
  const region = given?.trim() ?? "";
  if (region === "") return {};
  if (!REGION_SHAPE.test(region))
    throw new Error(
      `the build variable ${REGION_VARIABLE} must be a cloud region such as aws:eu-central-1 (docs/self-hosting/automatic-deploys.md)`,
    );
  return { placement: { region } };
}

/**
 * @param {WranglerConfig} api the API's `wrangler.jsonc`
 * @param {Record<string, string | undefined>} env the build's variables
 * @returns {WranglerConfig}
 */
export function buildApiConfig(api, env) {
  const branch = env["WORKERS_CI_BRANCH"];
  if (branch !== undefined && branch !== PRODUCTION_BRANCH)
    throw new Error(
      `this build is for the branch "${branch}"; only ${PRODUCTION_BRANCH} may deploy, because a deploy migrates the production database. Turn off non-production branch builds`,
    );
  const { create } = resourcePlan(api, BUILD_PREFIX);
  /** @type {Map<string, string>} */
  const ids = new Map();
  for (const { variable, kind, label, shape } of ID_VARIABLES) {
    const id = env[variable]?.trim() ?? "";
    const [resource, ...others] = create.filter((item) => item.kind === kind);
    if (resource === undefined || others.length > 0)
      throw new Error(`apps/api/wrangler.jsonc must have exactly one ${label} for this build`);
    if (!shape.test(id))
      throw new Error(
        `set the build variable ${variable} to the id of the ${label} ${resource.name} (docs/self-hosting/automatic-deploys.md)`,
      );
    ids.set(`${kind}:${resource.name}`, id);
  }
  return {
    ...selfHostApiConfig(api, BUILD_PREFIX, ids),
    ...placementIn(env[REGION_VARIABLE]),
  };
}
