// @ts-check
/**
 * The self-host Wrangler configurations (T-066, F-051). The repository's own
 * `wrangler.jsonc` files describe staging (decision D-019); a self-hoster's
 * Workers are the same code bound to resources in their own account. This
 * module reads both files, lists the resources they need under the
 * self-hoster's prefix, and writes `wrangler.self-host.jsonc` beside each
 * one with the self-hoster's names and ids. A key it does not know stops it,
 * so a binding added to `wrangler.jsonc` later is never silently left out.
 */
import { readFileSync } from "node:fs";
import { rateLimitNamespaceId } from "./rate-limiter.mjs";
export { rateLimitNamespaceId };

/** Every staging resource name starts with one of these (docs/infrastructure.md). */
const STAGING_NAME = "zorli-staging";
const STAGING_DATASET = "zorli_staging";

/** The file each self-host configuration is written to, beside `wrangler.jsonc`. */
export const SELF_HOST_CONFIG = "wrangler.self-host.jsonc";

/** The Vectorize index for memory and semantic search (docs/ARCHITECTURE.md, Vectorize). */
export const VECTORIZE_BINDING = "VECTORIZE";
/** `@cf/baai/bge-base-en-v1.5`, Workers AI's default text embedding model, writes 768 numbers. */
export const VECTORIZE_DIMENSIONS = 768;
export const VECTORIZE_METRIC = "cosine";

/** Top-level keys of the API's `wrangler.jsonc` this script knows how to carry over. */
const API_KEYS = new Set([
  "$schema",
  "name",
  "main",
  "compatibility_date",
  "compatibility_flags",
  "workers_dev",
  "keep_vars",
  "observability",
  "d1_databases",
  "r2_buckets",
  "kv_namespaces",
  "analytics_engine_datasets",
  "ratelimits",
  "queues",
  "triggers",
  "durable_objects",
  "workflows",
  "migrations",
  "env",
]);
/** Bindings only the deployed `staging` environment has (it repeats every other one). */
const STAGING_ONLY = new Set(["ai", "browser"]);
const APP_KEYS = new Set([
  "$schema",
  "name",
  "main",
  "compatibility_date",
  "workers_dev",
  "keep_vars",
  "observability",
  "assets",
  "env",
]);

/**
 * @typedef {Record<string, any>} WranglerConfig
 * @typedef {"d1" | "r2" | "kv" | "queue" | "vectorize" | "ai_gateway"} ResourceKind
 * @typedef {{ kind: ResourceKind, name: string, binding: string }} Resource
 * @typedef {{ kind: "durable_object" | "workflow" | "dataset", name: string, binding: string }} OnDeploy
 */

/**
 * A wrangler.jsonc without its whole-line comments, the only kind the
 * repository's configurations use (as packages/config/test/staging.test.js).
 * @param {string} path
 * @returns {WranglerConfig}
 */
export function readWranglerConfig(path) {
  const text = readFileSync(path, "utf8")
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("//"))
    .join("\n")
    // An editor may have added the trailing commas JSONC allows.
    .replace(/,(\s*[}\]])/g, "$1");
  return /** @type {WranglerConfig} */ (JSON.parse(text));
}

/**
 * A prefix every resource name can carry: Worker, D1, R2, queue and
 * gateway names allow lowercase letters, digits and hyphens.
 * @param {string} prefix
 * @returns {string | null} what is wrong, or null
 */
export function prefixProblem(prefix) {
  if (!/^[a-z][a-z0-9-]{1,22}[a-z0-9]$/.test(prefix)) {
    return "use 3 to 24 lowercase letters, digits and hyphens, starting with a letter and not ending with a hyphen";
  }
  if (prefix.includes("--")) return "do not use two hyphens in a row";
  return null;
}

/**
 * A staging resource name under the self-hoster's prefix.
 * @param {string} name
 * @param {string} prefix
 * @returns {string}
 */
export function renamed(name, prefix) {
  if (name.startsWith(STAGING_NAME)) return `${prefix}${name.slice(STAGING_NAME.length)}`;
  if (name.startsWith(STAGING_DATASET)) {
    return `${prefix.replaceAll("-", "_")}${name.slice(STAGING_DATASET.length)}`;
  }
  throw new Error(`"${name}" in wrangler.jsonc does not start with ${STAGING_NAME}`);
}

/**
 * @param {WranglerConfig} config
 * @param {Set<string>} known
 * @param {string} file
 */
function checkKeys(config, known, file) {
  const unknown = Object.keys(config).filter((key) => !known.has(key));
  if (unknown.length > 0) {
    throw new Error(
      `${file} has ${unknown.join(", ")}, which scripts/setup-cloudflare does not know how to set up yet; teach it before deploying`,
    );
  }
}

/**
 * Checks the API's configuration and returns its deployed environment.
 * @param {WranglerConfig} api
 * @returns {WranglerConfig}
 */
function stagingOf(api) {
  checkKeys(api, API_KEYS, "apps/api/wrangler.jsonc");
  const staging = api["env"]?.["staging"];
  if (staging === undefined) throw new Error("apps/api/wrangler.jsonc has no staging environment");
  const allowed = new Set([...API_KEYS, ...STAGING_ONLY]);
  checkKeys(staging, allowed, "apps/api/wrangler.jsonc (env.staging)");
  return staging;
}

/**
 * A copy without `env`: the self-host Worker is the top level, with no environments.
 * @param {WranglerConfig} config
 * @returns {WranglerConfig}
 */
function withoutEnvironments(config) {
  const copy = { ...config };
  delete copy["env"];
  return copy;
}

/**
 * The KV namespace's title for a binding (staging's is `zorli-staging-cache`).
 * @param {string} prefix
 * @param {string} binding
 */
export function kvTitle(prefix, binding) {
  return `${prefix}-${binding.toLowerCase()}`;
}

/**
 * Every queue the API produces to or consumes from, dead-letter queues included.
 * @param {WranglerConfig} api
 * @returns {string[]}
 */
function queueNames(api) {
  /** @type {Set<string>} */
  const names = new Set();
  for (const producer of api["queues"]?.["producers"] ?? []) names.add(producer.queue);
  for (const consumer of api["queues"]?.["consumers"] ?? []) {
    names.add(consumer.queue);
    if (consumer.dead_letter_queue) names.add(consumer.dead_letter_queue);
  }
  return [...names];
}

/**
 * The resources the script creates, and those Cloudflare creates on deploy.
 * @param {WranglerConfig} api
 * @param {string} prefix
 * @returns {{ create: Resource[], onDeploy: OnDeploy[] }}
 */
export function resourcePlan(api, prefix) {
  stagingOf(api);
  /** @type {Resource[]} */
  const create = [];
  for (const db of api["d1_databases"] ?? []) {
    create.push({ kind: "d1", name: renamed(db.database_name, prefix), binding: db.binding });
  }
  for (const bucket of api["r2_buckets"] ?? []) {
    create.push({ kind: "r2", name: renamed(bucket.bucket_name, prefix), binding: bucket.binding });
  }
  for (const kv of api["kv_namespaces"] ?? []) {
    create.push({ kind: "kv", name: kvTitle(prefix, kv.binding), binding: kv.binding });
  }
  for (const queue of queueNames(api)) {
    create.push({ kind: "queue", name: renamed(queue, prefix), binding: "" });
  }
  create.push({ kind: "vectorize", name: `${prefix}-memory`, binding: VECTORIZE_BINDING });
  create.push({ kind: "ai_gateway", name: prefix, binding: "" });
  /** @type {OnDeploy[]} */
  const onDeploy = [];
  for (const object of api["durable_objects"]?.["bindings"] ?? []) {
    onDeploy.push({ kind: "durable_object", name: object.class_name, binding: object.name });
  }
  for (const workflow of api["workflows"] ?? []) {
    onDeploy.push({
      kind: "workflow",
      name: renamed(workflow.name, prefix),
      binding: workflow.binding,
    });
  }
  for (const dataset of api["analytics_engine_datasets"] ?? []) {
    onDeploy.push({
      kind: "dataset",
      name: renamed(dataset.dataset, prefix),
      binding: dataset.binding,
    });
  }
  return { create, onDeploy };
}

/**
 * The API Worker's self-host configuration: the top level's bindings and
 * settings plus the staging environment's Workers AI and Browser Run, every
 * name under the prefix and every id from the self-hoster's account.
 * @param {WranglerConfig} api
 * @param {string} prefix
 * @param {Map<string, string>} ids `<kind>:<name>` to id (D1 and KV are needed)
 * @returns {WranglerConfig}
 */
export function selfHostApiConfig(api, prefix, ids) {
  const staging = stagingOf(api);
  const top = withoutEnvironments(api);
  /** @param {ResourceKind} kind @param {string} name */
  const idOf = (kind, name) => {
    const id = ids.get(`${kind}:${name}`);
    if (id === undefined) throw new Error(`no id for the ${kind} ${name}`);
    return id;
  };
  const queues = api["queues"] ?? {};
  return {
    ...top,
    name: `${prefix}-api`,
    ...Object.fromEntries(
      [...STAGING_ONLY].filter((key) => key in staging).map((key) => [key, staging[key]]),
    ),
    d1_databases: (api["d1_databases"] ?? []).map((/** @type {any} */ db) => ({
      ...db,
      database_name: renamed(db.database_name, prefix),
      database_id: idOf("d1", renamed(db.database_name, prefix)),
    })),
    r2_buckets: (api["r2_buckets"] ?? []).map((/** @type {any} */ bucket) => ({
      ...bucket,
      bucket_name: renamed(bucket.bucket_name, prefix),
    })),
    kv_namespaces: (api["kv_namespaces"] ?? []).map((/** @type {any} */ kv) => ({
      binding: kv.binding,
      id: idOf("kv", kvTitle(prefix, kv.binding)),
    })),
    analytics_engine_datasets: (api["analytics_engine_datasets"] ?? []).map(
      (/** @type {any} */ dataset) => ({ ...dataset, dataset: renamed(dataset.dataset, prefix) }),
    ),
    ratelimits: (api["ratelimits"] ?? []).map((/** @type {any} */ limiter) => ({
      ...limiter,
      namespace_id: rateLimitNamespaceId(prefix, limiter.name),
    })),
    vectorize: [{ binding: VECTORIZE_BINDING, index_name: `${prefix}-memory` }],
    queues: {
      producers: (queues.producers ?? []).map((/** @type {any} */ producer) => ({
        ...producer,
        queue: renamed(producer.queue, prefix),
      })),
      consumers: (queues.consumers ?? []).map((/** @type {any} */ consumer) => ({
        ...consumer,
        queue: renamed(consumer.queue, prefix),
        ...(consumer.dead_letter_queue
          ? { dead_letter_queue: renamed(consumer.dead_letter_queue, prefix) }
          : {}),
      })),
    },
    workflows: (api["workflows"] ?? []).map((/** @type {any} */ workflow) => ({
      ...workflow,
      name: renamed(workflow.name, prefix),
    })),
  };
}

/**
 * The App Worker's self-host configuration: named `<prefix>-app`, so it
 * finds `<prefix>-api` on the same workers.dev subdomain (D-024).
 * @param {WranglerConfig} app
 * @param {string} prefix
 * @returns {WranglerConfig}
 */
export function selfHostAppConfig(app, prefix) {
  checkKeys(app, APP_KEYS, "apps/app/wrangler.jsonc");
  const top = withoutEnvironments(app);
  return { ...top, name: `${prefix}-app` };
}
