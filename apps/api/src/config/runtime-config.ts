/**
 * The runtime config: what one deployment needs to know about itself, read
 * per request so one build works everywhere (F-007). `/config.json` serves the
 * public part to the app; CORS reads the app origins.
 *
 * The source is pluggable. Until the settings registry exists (T-012) the
 * values come from Worker variables set in the Cloudflare dashboard; T-012 or
 * T-013 swaps in a settings-backed source in `src/http/routes/index.ts`.
 * Nothing here is secret, and no secret may be added (AC-F007-3).
 */
import { z } from "zod";
import type { WorkerVariables } from "./env.ts";
import { WORKER_VARIABLE_NAMES } from "./env.ts";
import { isLocalHost, sameSite } from "./registrable-domain.ts";

export interface RuntimeConfig {
  /** The API's origin, without a trailing slash. */
  apiBaseUrl: string;
  /** Exact origins allowed to call the API with credentials. */
  appOrigins: readonly string[];
  /** BuildBase's public details: the app's BuildBase provider needs all three (T-019, CR-032). */
  buildbase: { serverUrl: string; orgId: string; clientId: string };
}

/**
 * `appOrigins` is set on a failure when only BuildBase's ids are missing or
 * invalid, as before first-run setup: the app origins may then still call
 * the API, so the setup page can reach `/v1/setup/*` (T-019, CR-032).
 */
export type RuntimeConfigResult =
  | { ok: true; config: RuntimeConfig }
  | { ok: false; missing: readonly string[]; appOrigins?: readonly string[] };

/**
 * BuildBase's API for organisations on its hosted service, served to the app
 * when the BuildBase ids come from Worker variables; setup saves its own.
 */
export const DEFAULT_BUILDBASE_SERVER_URL = "https://api.console.buildbase.app";

/** Reads the runtime config for one request. */
export type RuntimeConfigSource = (env: WorkerVariables) => Promise<RuntimeConfigResult>;

function isWebOrigin(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  if (url.origin !== value) return false;
  return url.protocol === "https:" || (url.protocol === "http:" && isLocalHost(url.hostname));
}

const originSchema = z.string().trim().refine(isWebOrigin, "not an http(s) origin");

const deploymentSchema = z
  .object({
    API_BASE_URL: z
      .string()
      .trim()
      .transform((value) => value.replace(/\/+$/, ""))
      .pipe(originSchema),
    APP_ORIGINS: z
      .string()
      .transform((value) =>
        value
          .split(",")
          .map((origin) => origin.trim())
          .filter((origin) => origin !== ""),
      )
      .pipe(z.array(originSchema).min(1)),
  })
  .superRefine((vars, ctx) => {
    if (!URL.canParse(vars.API_BASE_URL)) return;
    const apiHost = new URL(vars.API_BASE_URL).hostname;
    vars.APP_ORIGINS.forEach((origin, index) => {
      if (URL.canParse(origin) && !sameSite(new URL(origin).hostname, apiHost))
        ctx.addIssue({
          code: "custom",
          path: ["APP_ORIGINS", index],
          message: "not on the API's registrable domain",
        });
    });
  });

const buildBaseSchema = z.object({
  BUILDBASE_ORG_ID: z.string().regex(/^[0-9a-f]{24}$/),
  BUILDBASE_CLIENT_ID: z.string().trim().min(1),
});

function issuesOf(result: { success: boolean; error?: z.ZodError }): Set<string> {
  return new Set(result.error?.issues.map((issue) => String(issue.path[0])) ?? []);
}

/**
 * Parses the variables; on failure names the variables that are missing or
 * invalid. `buildBaseServerUrl` is the BuildBase API the ids belong to.
 */
export function readRuntimeConfig(
  vars: WorkerVariables,
  buildBaseServerUrl: string = DEFAULT_BUILDBASE_SERVER_URL,
): RuntimeConfigResult {
  const input = Object.fromEntries(WORKER_VARIABLE_NAMES.map((name) => [name, vars[name]]));
  const deployment = deploymentSchema.safeParse(input);
  const buildbase = buildBaseSchema.safeParse(input);
  if (!deployment.success || !buildbase.success) {
    const missing = new Set([...issuesOf(deployment), ...issuesOf(buildbase)]);
    return {
      ok: false,
      missing: WORKER_VARIABLE_NAMES.filter((name) => missing.has(name)),
      ...(deployment.success
        ? { appOrigins: Object.freeze([...new Set(deployment.data.APP_ORIGINS)]) }
        : {}),
    };
  }
  return {
    ok: true,
    config: {
      apiBaseUrl: deployment.data.API_BASE_URL,
      appOrigins: Object.freeze([...new Set(deployment.data.APP_ORIGINS)]),
      buildbase: {
        serverUrl: buildBaseServerUrl.replace(/\/+$/, ""),
        orgId: buildbase.data.BUILDBASE_ORG_ID,
        clientId: buildbase.data.BUILDBASE_CLIENT_ID,
      },
    },
  };
}

/** The default source: Worker variables (see the module comment). */
export const workerVariablesConfigSource: RuntimeConfigSource = (env) =>
  Promise.resolve(readRuntimeConfig(env));
