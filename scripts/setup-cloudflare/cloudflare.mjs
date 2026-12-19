// @ts-check
/**
 * The few Cloudflare API calls scripts/setup-cloudflare.mjs makes (T-066):
 * find a resource by name, create it when missing, and read what a deploy
 * created. Every call carries the person's own API token from their shell;
 * the token is sent to the API address only and never printed, logged or
 * written. An error names Cloudflare's message and code, never the token.
 */
import { VECTORIZE_DIMENSIONS, VECTORIZE_METRIC } from "./config.mjs";

export const CLOUDFLARE_API = "https://api.cloudflare.com/client/v4";
/** Items asked for per page when listing. */
const PAGE_ITEMS = 100;
/** Pages read at most per list, so a broken answer can never loop forever. */
const LAST_PAGE = 50;

/**
 * @typedef {(input: string, init?: RequestInit) => Promise<Response>} Fetch
 * @typedef {{ get: (path: string) => Promise<any>, post: (path: string, body: unknown) => Promise<any>, put: (path: string, body: unknown) => Promise<any> }} Api
 * @typedef {import("./config.mjs").Resource} Resource
 */

/**
 * @param {{ token: string, fetch: Fetch, base?: string }} options
 * @returns {Api & { raw: (path: string) => Promise<any> }}
 */
export function cloudflareApi({ token, fetch, base = CLOUDFLARE_API }) {
  /**
   * @param {string} method
   * @param {string} path
   * @param {unknown} [body]
   */
  async function call(method, path, body) {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    /** @type {any} */
    const answer = await response.json().catch(() => null);
    if (!response.ok || answer?.success === false || answer === null) {
      const errors = Array.isArray(answer?.errors) ? answer.errors : [];
      const detail = errors
        .map((/** @type {any} */ e) => `${e.message} (code ${e.code})`)
        .join("; ");
      throw new Error(
        `Cloudflare answered ${response.status} to ${method} ${path}${detail ? `: ${detail}` : ""}`,
      );
    }
    return answer;
  }
  return {
    get: async (path) => (await call("GET", path)).result,
    post: async (path, body) => (await call("POST", path, body)).result,
    // T-075 (CR-098): scripts/switch-domains.mjs attaches custom domains with PUT.
    put: async (path, body) => (await call("PUT", path, body)).result,
    raw: (path) => call("GET", path),
  };
}

/**
 * Every item of a paged list (`page` and `per_page`).
 * @param {Api & { raw: (path: string) => Promise<any> }} api
 * @param {string} path
 * @returns {Promise<any[]>}
 */
export async function listAll(api, path) {
  /** @type {any[]} */
  const items = [];
  const join = path.includes("?") ? "&" : "?";
  for (let page = 1; page <= LAST_PAGE; page += 1) {
    const answer = await api.raw(`${path}${join}page=${page}&per_page=${PAGE_ITEMS}`);
    const result = Array.isArray(answer.result) ? answer.result : [];
    items.push(...result);
    const pages = answer.result_info?.total_pages;
    if (result.length < PAGE_ITEMS || (typeof pages === "number" && page >= pages)) break;
  }
  return items;
}

/**
 * The account to work in: the one named, else the only one the token sees.
 * @param {Api & { raw: (path: string) => Promise<any> }} api
 * @param {string | undefined} named
 * @returns {Promise<string>}
 */
export async function resolveAccount(api, named) {
  if (named) return named;
  const accounts = await listAll(api, "/accounts");
  if (accounts.length === 1) return accounts[0].id;
  if (accounts.length === 0)
    throw new Error(
      "the API token sees no account; give it the permissions in docs/self-hosting/README.md",
    );
  const list = accounts.map((/** @type {any} */ a) => `${a.id} (${a.name})`).join(", ");
  throw new Error(
    `the API token sees ${accounts.length} accounts; pass --account-id, one of ${list}`,
  );
}

/**
 * How to find and create each kind of resource. `find` answers its id (the
 * name where Cloudflare addresses it by name) or null; `create` its new id.
 * @type {Record<import("./config.mjs").ResourceKind, {
 *   label: string,
 *   find: (api: Api & { raw: (path: string) => Promise<any> }, account: string, name: string) => Promise<string | null>,
 *   create: (api: Api, account: string, name: string, options: { location?: string | undefined }) => Promise<string>,
 * }>}
 */
export const KINDS = {
  d1: {
    label: "D1 database",
    find: async (api, account, name) => {
      const found = await listAll(
        api,
        `/accounts/${account}/d1/database?name=${encodeURIComponent(name)}`,
      );
      return found.find((db) => db.name === name)?.uuid ?? null;
    },
    create: async (api, account, name, { location }) => {
      const db = await api.post(`/accounts/${account}/d1/database`, {
        name,
        ...(location ? { primary_location_hint: location } : {}),
      });
      return db.uuid;
    },
  },
  r2: {
    label: "R2 bucket",
    find: async (api, account, name) => {
      const result = await api.get(
        `/accounts/${account}/r2/buckets?name_contains=${encodeURIComponent(name)}`,
      );
      const buckets = Array.isArray(result?.buckets) ? result.buckets : [];
      return buckets.some((/** @type {any} */ bucket) => bucket.name === name) ? name : null;
    },
    create: async (api, account, name, { location }) => {
      await api.post(`/accounts/${account}/r2/buckets`, {
        name,
        ...(location ? { locationHint: location } : {}),
      });
      return name;
    },
  },
  kv: {
    label: "KV namespace",
    find: async (api, account, name) => {
      const found = await listAll(api, `/accounts/${account}/storage/kv/namespaces`);
      return found.find((namespace) => namespace.title === name)?.id ?? null;
    },
    create: async (api, account, name) =>
      (await api.post(`/accounts/${account}/storage/kv/namespaces`, { title: name })).id,
  },
  queue: {
    label: "Queue",
    find: async (api, account, name) => {
      const found = await listAll(api, `/accounts/${account}/queues`);
      return found.find((queue) => queue.queue_name === name)?.queue_id ?? null;
    },
    create: async (api, account, name) =>
      (await api.post(`/accounts/${account}/queues`, { queue_name: name })).queue_id,
  },
  vectorize: {
    label: "Vectorize index",
    find: async (api, account, name) => {
      const found = await api.get(`/accounts/${account}/vectorize/v2/indexes`);
      return (Array.isArray(found) ? found : []).some((index) => index.name === name) ? name : null;
    },
    create: async (api, account, name) => {
      await api.post(`/accounts/${account}/vectorize/v2/indexes`, {
        name,
        description: "coldmailer memory and semantic search",
        config: { dimensions: VECTORIZE_DIMENSIONS, metric: VECTORIZE_METRIC },
      });
      return name;
    },
  },
  ai_gateway: {
    label: "AI Gateway",
    find: async (api, account, name) => {
      const found = await listAll(api, `/accounts/${account}/ai-gateway/gateways`);
      return found.some((gateway) => gateway.id === name) ? name : null;
    },
    create: async (api, account, name) => {
      // Logs off: prompts carry email bodies, and the gateway's log store is
      // out of reach of a data-rights erase (CR-139). No cache and no rate
      // limit: the API applies its own limits.
      await api.post(`/accounts/${account}/ai-gateway/gateways`, {
        id: name,
        cache_ttl: 0,
        cache_invalidate_on_update: false,
        collect_logs: false,
        rate_limiting_interval: 0,
        rate_limiting_limit: 0,
        rate_limiting_technique: "fixed",
      });
      return name;
    },
  },
};

/**
 * What a deploy of the API Worker created: its Durable Object namespaces and
 * Workflows, whether MASTER_KEY is set, and the account's workers.dev subdomain.
 * @param {Api & { raw: (path: string) => Promise<any> }} api
 * @param {string} account
 * @param {string} worker
 */
export async function deployedState(api, account, worker) {
  const namespaces = await listAll(api, `/accounts/${account}/workers/durable_objects/namespaces`);
  const workflows = await listAll(api, `/accounts/${account}/workflows`);
  const secrets = await api.get(`/accounts/${account}/workers/scripts/${worker}/secrets`);
  return {
    durableObjects: namespaces.filter((n) => n.script === worker).map((n) => String(n.class)),
    workflows: workflows.filter((w) => w.script_name === worker).map((w) => String(w.name)),
    masterKeySet: (Array.isArray(secrets) ? secrets : []).some((s) => s.name === "MASTER_KEY"),
  };
}

/**
 * The account's workers.dev subdomain, or null when it has none yet.
 * @param {Api} api
 * @param {string} account
 * @returns {Promise<string | null>}
 */
export async function workersSubdomain(api, account) {
  try {
    const result = await api.get(`/accounts/${account}/workers/subdomain`);
    return typeof result?.subdomain === "string" ? result.subdomain : null;
  } catch {
    return null;
  }
}
