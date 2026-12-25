/**
 * The runtime config: what one deployment needs to know about itself, read
 * per request so one build works everywhere (F-007). `/config.json` serves the
 * public part to the app; CORS reads the app origins.
 *
 * Decision D-024: nothing here needs a variable. The API's base URL is the
 * origin the request reached; the app origins are those saved in setup, else
 * a default derived from that origin (`app-origins.ts`); BuildBase's ids come
 * from setup. The variables (`API_BASE_URL`, `APP_ORIGINS`, `BUILDBASE_*`)
 * still work as optional overrides; one that is set but invalid is named in
 * the 503 answer. The source is pluggable: `src/http/routes/index.ts` installs
 * setup's (`src/platform/setup/worker.ts`). Nothing here is secret, and no
 * secret may be added (AC-F007-3).
 */
import { DEFAULT_BUILDBASE_SERVER_URL } from "@ce/core/deployment";
import { z } from "zod";
import {
  derivedOriginPolicy,
  isWebOrigin,
  type AppOriginPolicy,
  type AppOriginSource,
} from "./app-origins.ts";
import type { WorkerVariables } from "./env.ts";
import { RUNTIME_CONFIG_VARIABLES } from "./env.ts";
import { sameSite } from "./registrable-domain.ts";

export interface RuntimeConfig {
  /** The API's origin, without a trailing slash. */
  apiBaseUrl: string;
  /** Exact origins allowed to call the API with credentials (empty for the derived default). */
  appOrigins: readonly string[];
  /** Where the allowed app origins came from, and the derived default's site. */
  appOriginPolicy: AppOriginPolicy;
  /** BuildBase's public details: the app's BuildBase provider needs all three (T-019, CR-032). */
  buildbase: { serverUrl: string; orgId: string; clientId: string };
}

/**
 * `appOriginPolicy` is set on a failure when only BuildBase's ids are missing
 * or invalid, as before first-run setup: the app origins may then still call
 * the API, so the setup page can reach `/v1/setup/*` (T-019, CR-032).
 */
export type RuntimeConfigResult =
  | { ok: true; config: RuntimeConfig }
  | {
      ok: false;
      missing: readonly string[];
      appOrigins?: readonly string[];
      appOriginPolicy?: AppOriginPolicy;
    };

/** What the runtime config may derive from besides the variables. */
export interface RuntimeConfigContext {
  /** The URL of the request being answered: its origin is the API's base URL. */
  requestUrl?: string;
  /** App origins an instance admin saved in setup (D-024). */
  savedAppOrigins?: readonly string[];
}

/** Reads the runtime config for one request. */
export type RuntimeConfigSource = (
  env: WorkerVariables,
  context?: RuntimeConfigContext,
) => Promise<RuntimeConfigResult>;

const originSchema = z.string().trim().refine(isWebOrigin, "not an http(s) origin");

const apiBaseUrlSchema = z
  .string()
  .trim()
  .transform((value) => value.replace(/\/+$/, ""))
  .pipe(originSchema);

const originListSchema = z
  .string()
  .transform((value) =>
    value
      .split(",")
      .map((origin) => origin.trim())
      .filter((origin) => origin !== ""),
  )
  .pipe(z.array(originSchema).min(1));

const buildBaseSchema = z.object({
  BUILDBASE_ORG_ID: z.string().regex(/^[0-9a-f]{24}$/),
  BUILDBASE_CLIENT_ID: z.string().trim().min(1),
});

/** A variable counts as set when it holds more than white space. */
function isSet(value: string | undefined): value is string {
  return value !== undefined && value.trim() !== "";
}

/** The API's base URL: the API_BASE_URL override, else the request's origin. */
function apiBaseUrlOf(vars: WorkerVariables, context: RuntimeConfigContext): string | null {
  if (isSet(vars.API_BASE_URL)) {
    const parsed = apiBaseUrlSchema.safeParse(vars.API_BASE_URL);
    return parsed.success ? parsed.data : null;
  }
  if (context.requestUrl === undefined || !URL.canParse(context.requestUrl)) return null;
  const origin = new URL(context.requestUrl).origin;
  return isWebOrigin(origin) ? origin : null;
}

function exactPolicy(
  source: AppOriginSource,
  origins: readonly string[],
  apiBaseUrl: string,
): AppOriginPolicy | null {
  const apiHost = new URL(apiBaseUrl).hostname;
  if (!origins.every((origin) => sameSite(new URL(origin).hostname, apiHost))) return null;
  return { source, origins: Object.freeze([...new Set(origins)]), site: null };
}

/**
 * The APP_ORIGINS list for the address this request reached (CR-188). Without
 * an API_BASE_URL override the API answers on several addresses at once, such
 * as workers.dev and the instance's own domain while it moves, so the list may
 * name the app of each and only those on this address's site count. With the
 * override there is one address, and an origin on another site is a mistake.
 */
function variablePolicy(
  vars: WorkerVariables,
  listed: readonly string[],
  apiBaseUrl: string,
): AppOriginPolicy | null {
  if (isSet(vars.API_BASE_URL)) return exactPolicy("variable", listed, apiBaseUrl);
  const apiHost = new URL(apiBaseUrl).hostname;
  const here = listed.filter((origin) => sameSite(new URL(origin).hostname, apiHost));
  return here.length === 0 ? null : exactPolicy("variable", here, apiBaseUrl);
}

/** The app origins: APP_ORIGINS, else setup's saved list, else the derived default. */
function originPolicyOf(
  vars: WorkerVariables,
  context: RuntimeConfigContext,
  apiBaseUrl: string,
): AppOriginPolicy | null {
  if (isSet(vars.APP_ORIGINS)) {
    const parsed = originListSchema.safeParse(vars.APP_ORIGINS);
    return parsed.success ? variablePolicy(vars, parsed.data, apiBaseUrl) : null;
  }
  const saved = context.savedAppOrigins ?? [];
  if (saved.length > 0) {
    const valid = saved.every((origin) => originSchema.safeParse(origin).success);
    return valid ? exactPolicy("settings", saved, apiBaseUrl) : null;
  }
  return derivedOriginPolicy(apiBaseUrl);
}

function issuesOf(result: { success: boolean; error?: z.ZodError }): Set<string> {
  return new Set(result.error?.issues.map((issue) => String(issue.path[0])) ?? []);
}

/**
 * Reads the runtime config; on failure names the variables that are missing
 * or invalid. `buildBaseServerUrl` is the BuildBase API the ids belong to.
 */
export function readRuntimeConfig(
  vars: WorkerVariables,
  buildBaseServerUrl: string = DEFAULT_BUILDBASE_SERVER_URL,
  context: RuntimeConfigContext = {},
): RuntimeConfigResult {
  const apiBaseUrl = apiBaseUrlOf(vars, context);
  const policy = apiBaseUrl === null ? null : originPolicyOf(vars, context, apiBaseUrl);
  const input = Object.fromEntries(RUNTIME_CONFIG_VARIABLES.map((name) => [name, vars[name]]));
  const buildbase = buildBaseSchema.safeParse(input);
  if (apiBaseUrl === null || policy === null || !buildbase.success) {
    const missing = new Set(issuesOf(buildbase));
    if (apiBaseUrl === null) missing.add("API_BASE_URL");
    else if (policy === null) missing.add("APP_ORIGINS");
    return {
      ok: false,
      missing: RUNTIME_CONFIG_VARIABLES.filter((name) => missing.has(name)),
      ...(policy === null ? {} : { appOrigins: policy.origins, appOriginPolicy: policy }),
    };
  }
  return {
    ok: true,
    config: {
      apiBaseUrl,
      appOrigins: policy.origins,
      appOriginPolicy: policy,
      buildbase: {
        serverUrl: buildBaseServerUrl.replace(/\/+$/, ""),
        orgId: buildbase.data.BUILDBASE_ORG_ID,
        clientId: buildbase.data.BUILDBASE_CLIENT_ID,
      },
    },
  };
}

/** A source of Worker variables and the request alone, for the HTTP layer's own tests. */
export const workerVariablesConfigSource: RuntimeConfigSource = (env, context) =>
  Promise.resolve(readRuntimeConfig(env, DEFAULT_BUILDBASE_SERVER_URL, context));
