// @ts-check
/**
 * The Cloudflare reads of scripts/switch-domains.mjs (T-075): the zone that
 * holds a host, a Worker's plain-text variables, and which overrides would
 * still pin the old workers.dev hosts (docs/configuration.md). Answers are
 * parsed with zod; the token stays inside the API helper of
 * scripts/setup-cloudflare/cloudflare.mjs.
 */
import { z } from "zod";

export const zonesSchema = z.array(z.object({ id: z.string(), name: z.string() }));
export const domainsSchema = z.array(
  z.object({ hostname: z.string(), service: z.string(), zone_id: z.string().optional() }),
);
export const settingsSchema = z.object({
  bindings: z.array(z.object({ name: z.string(), type: z.string(), text: z.string().optional() })),
});
export const recordsSchema = z.array(z.object({ type: z.string(), name: z.string() }));
/** A lowercase DNS host such as app.example.com or a bare example.com, not on workers.dev. Null when fine. @param {string} host */
export function hostProblem(host) {
  if (!/^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.){1,}[a-z]{2,63}$/.test(host))
    return "give a lowercase host such as app.example.com, without https:// or a path";
  if (host.endsWith(".workers.dev")) return "give your own domain, not workers.dev";
  return null;
}

/**
 * The API host the app finds by itself: its first label's last `app` part
 * becomes `api`, and a bare domain's is on its `api` subdomain, as
 * `siblingOrigin` in packages/core/src/deployment does.
 * @param {string} appHost
 */
export function siblingApiHost(appHost) {
  const [first = "", ...rest] = appHost.split(".");
  if (rest.length === 1) return `api.${appHost}`;
  const parts = first.split("-");
  const index = parts.lastIndexOf("app");
  if (index < 0) return null;
  parts[index] = "api";
  return [parts.join("-"), ...rest].join(".");
}

/** @param {import("../setup-cloudflare/cloudflare.mjs").Api} api @param {string} account @param {string} host */
export async function findZone(api, account, host) {
  const labels = host.split(".");
  for (let start = 0; start < labels.length - 1; start += 1) {
    const name = labels.slice(start).join(".");
    const zones = zonesSchema.parse(
      await api.get(`/zones?name=${encodeURIComponent(name)}&account.id=${account}`),
    );
    const zone = zones.find((z) => z.name === name);
    if (zone) return zone;
  }
  throw new Error(
    `no zone of this account holds ${host}: add the domain to Cloudflare first (docs/DOMAINS.md)`,
  );
}

/** The Worker's plain-text variables. @param {import("../setup-cloudflare/cloudflare.mjs").Api} api @param {string} account @param {string} worker */
export async function workerVariables(api, account, worker) {
  let answer;
  try {
    answer = await api.get(`/accounts/${account}/workers/scripts/${worker}/settings`);
  } catch (error) {
    throw new Error(
      `cannot read the Worker ${worker} (${error instanceof Error ? error.message : String(error)}); deploy it first or pass the right --prefix`,
      { cause: error },
    );
  }
  /** @type {Map<string, string>} */
  const vars = new Map();
  for (const b of settingsSchema.parse(answer).bindings)
    if (b.type === "plain_text" && b.text !== undefined) vars.set(b.name, b.text.trim());
  return vars;
}

/**
 * What the Workers' overrides would still pin to the old hosts (docs/configuration.md).
 * @param {Map<string, string>} appVars @param {Map<string, string>} apiVars
 * @param {string} appOrigin @param {string} apiOrigin
 */
export function overrideProblems(appVars, apiVars, appOrigin, apiOrigin) {
  /** @type {string[]} */
  const todo = [];
  const appBase = appVars.get("API_BASE_URL")?.replace(/\/+$/, "");
  if (appBase && appBase !== apiOrigin)
    todo.push(
      `App Worker variable API_BASE_URL names ${appBase}: change it to ${apiOrigin}, or delete it`,
    );
  const apiBase = apiVars.get("API_BASE_URL")?.replace(/\/+$/, "");
  if (apiBase && apiBase !== apiOrigin)
    todo.push(
      `API Worker variable API_BASE_URL names ${apiBase}: change it to ${apiOrigin}, or delete it`,
    );
  const origins = apiVars.get("APP_ORIGINS");
  if (
    origins &&
    !origins
      .split(",")
      .map((o) => o.trim().replace(/\/+$/, ""))
      .includes(appOrigin)
  )
    todo.push(`API Worker variable APP_ORIGINS leaves out ${appOrigin}: add it, or delete it`);
  return todo;
}
