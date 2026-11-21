// @ts-check
/**
 * The variables the real round trip reads from the person's own shell
 * (T-073). They are not Worker configuration (D-024 is unaffected) and are
 * documented in docs/staging.md, "Real mailbox round trip"; no value is ever
 * written to the repository. Parsed with zod; a problem names the variable,
 * never its value.
 */
import { CATCHUP_SYNC_MINUTES } from "@ce/core/constants";
import { z } from "zod";

/** Where the hosted sign-in returns when no session id is given. */
export const DEFAULT_SIGNIN_PORT = 8976;

/**
 * Every variable the harness reads, with whether a run needs it.
 * @type {readonly { name: string, required: boolean, purpose: string }[]}
 */
export const VARIABLES = Object.freeze([
  { name: "E2E_API_URL", required: true, purpose: "the staging API's address" },
  { name: "TEST_SENDER_EMAIL", required: true, purpose: "the sender mailbox (Google test user 1)" },
  { name: "TEST_PROSPECT_EMAIL", required: true, purpose: "the prospect (Google test user 2)" },
  {
    name: "TEST_PROSPECT_GOOGLE_CLIENT_ID",
    required: true,
    purpose: "the OAuth client the prospect's refresh token was issued to",
  },
  {
    name: "TEST_PROSPECT_GOOGLE_CLIENT_SECRET",
    required: true,
    purpose: "that OAuth client's secret",
  },
  {
    name: "TEST_PROSPECT_GOOGLE_REFRESH_TOKEN",
    required: true,
    purpose: "the prospect's refresh token (gmail.readonly and gmail.send)",
  },
  { name: "E2E_SESSION_ID", required: false, purpose: "a signed-in session of the test person" },
  { name: "E2E_SIGNIN_PORT", required: false, purpose: "the local port of the hosted sign-in" },
  { name: "E2E_WORKSPACE_ID", required: false, purpose: "the BuildBase workspace to act in" },
  { name: "E2E_WAIT_MINUTES", required: false, purpose: "the longest wait of each stage" },
]);

const optionalText = z
  .string()
  .trim()
  .transform((value) => (value === "" ? undefined : value))
  .optional();
const address = z.string().trim().toLowerCase().pipe(z.email());
const positiveInteger = z.coerce.number().int().positive();

const schema = z
  .object({
    E2E_API_URL: z.url(),
    TEST_SENDER_EMAIL: address,
    TEST_PROSPECT_EMAIL: address,
    TEST_PROSPECT_GOOGLE_CLIENT_ID: z.string().trim().min(1),
    TEST_PROSPECT_GOOGLE_CLIENT_SECRET: z.string().trim().min(1),
    TEST_PROSPECT_GOOGLE_REFRESH_TOKEN: z.string().trim().min(1),
    E2E_SESSION_ID: optionalText,
    E2E_SIGNIN_PORT: optionalText.pipe(positiveInteger.max(65535).optional()),
    E2E_WORKSPACE_ID: optionalText,
    E2E_WAIT_MINUTES: optionalText.pipe(positiveInteger.optional()),
  })
  .refine((env) => env.TEST_SENDER_EMAIL !== env.TEST_PROSPECT_EMAIL, {
    message: "the sender and the prospect must be two different test users",
    path: ["TEST_PROSPECT_EMAIL"],
  });

/**
 * @typedef {object} RoundTripConfig
 * @property {string} apiUrl
 * @property {string} senderEmail
 * @property {string} prospectEmail
 * @property {{ clientId: string, clientSecret: string, refreshToken: string }} prospectGoogle
 * @property {string | undefined} sessionId
 * @property {number} signInPort
 * @property {string | undefined} workspaceId
 * @property {number} waitMinutes
 */

/**
 * Reads the configuration, or answers the problems found (names only).
 * @param {Record<string, string | undefined>} env
 * @param {{ dryRun: boolean }} options
 * @returns {{ ok: true, config: RoundTripConfig } | { ok: false, problems: string[] }}
 */
export function readConfig(env, options) {
  const picked = Object.fromEntries(VARIABLES.map(({ name }) => [name, env[name]]));
  const parsed = schema.safeParse(picked);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((issue) => {
      const name = String(issue.path[0] ?? "configuration");
      const missing = env[name] === undefined || env[name] === "";
      return missing ? `${name} is not set` : `${name}: ${issue.message}`;
    });
    return { ok: false, problems: [...new Set(problems)] };
  }
  const value = parsed.data;
  const apiUrl = value.E2E_API_URL.replace(/\/+$/, "");
  if (!options.dryRun && !apiUrl.startsWith("https://"))
    return { ok: false, problems: ["E2E_API_URL must be an https address"] };
  return {
    ok: true,
    config: {
      apiUrl,
      senderEmail: value.TEST_SENDER_EMAIL,
      prospectEmail: value.TEST_PROSPECT_EMAIL,
      prospectGoogle: {
        clientId: value.TEST_PROSPECT_GOOGLE_CLIENT_ID,
        clientSecret: value.TEST_PROSPECT_GOOGLE_CLIENT_SECRET,
        refreshToken: value.TEST_PROSPECT_GOOGLE_REFRESH_TOKEN,
      },
      sessionId: value.E2E_SESSION_ID,
      signInPort: value.E2E_SIGNIN_PORT ?? DEFAULT_SIGNIN_PORT,
      workspaceId: value.E2E_WORKSPACE_ID,
      waitMinutes: value.E2E_WAIT_MINUTES ?? CATCHUP_SYNC_MINUTES,
    },
  };
}
