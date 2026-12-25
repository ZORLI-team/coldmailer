/**
 * The one-time OAuth state (AC-F018-1): a random value the provider brings
 * back to the callback, kept in KV (docs/ARCHITECTURE.md: OAuth state is a
 * short-lived cache) for OAUTH_STATE_TTL_SECONDS with what the callback needs:
 * who started, in which workspace, through which app, the visibility they
 * chose, where to send them back, and the PKCE verifier (RFC 7636, S256).
 *
 * The KV key is the SHA-256 of the state, so the stored entries never hold
 * a usable value. Taking the state deletes it: a second callback with the
 * same value finds nothing. The expiry is also checked against the clock,
 * since KV removes entries only eventually.
 */
import { OAUTH_STATE_TTL_SECONDS } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { idSchema } from "@ce/core/ids";
import { MS_PER_SECOND } from "@ce/core/time";
import { z } from "zod";
import { OAUTH_PROVIDERS } from "../../../objects/mailbox-coordinator/state.ts";
import { MAILBOX_ERRORS } from "../errors.ts";

const RANDOM_BYTES = 32;
const KEY_PREFIX = "oauth_state:";

export const oauthStateSchema = z.strictObject({
  workspaceId: idSchema("ws"),
  userId: z.string().min(1),
  provider: z.enum(OAUTH_PROVIDERS),
  providerAppId: idSchema("app"),
  providerAppScope: z.enum(["workspace", "instance"]),
  visibility: z.enum(["personal", "shared"]),
  codeVerifier: z.string().min(43),
  /** The app origin that started the flow; the callback sends the person back there. */
  returnTo: z.string().min(1),
  correlationId: idSchema("cor"),
  expiresAt: z.number().int(),
});
export type OAuthState = z.infer<typeof oauthStateSchema>;

function base64url(bytes: Uint8Array): string {
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function randomValue(): string {
  return base64url(crypto.getRandomValues(new Uint8Array(RANDOM_BYTES)));
}

async function sha256(text: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}

/** PKCE's S256 challenge of `verifier`. */
export async function codeChallengeOf(verifier: string): Promise<string> {
  return base64url(await sha256(verifier));
}

/** The stored text as JSON; null when it is not JSON (then the schema refuses it). */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function keyOf(state: string): Promise<string> {
  return `${KEY_PREFIX}${base64url(await sha256(state))}`;
}

export type NewOAuthState = Omit<OAuthState, "codeVerifier" | "expiresAt">;

export interface IssuedState {
  readonly state: string;
  readonly codeChallenge: string;
}

/** Saves a new state for `input`; answers it and the PKCE challenge. */
export async function issueState(
  kv: KVNamespace,
  input: NewOAuthState,
  now: number,
): Promise<IssuedState> {
  const state = randomValue();
  const codeVerifier = randomValue();
  const stored: OAuthState = {
    ...input,
    codeVerifier,
    expiresAt: now + OAUTH_STATE_TTL_SECONDS * MS_PER_SECOND,
  };
  await kv.put(await keyOf(state), JSON.stringify(stored), {
    expirationTtl: OAUTH_STATE_TTL_SECONDS,
  });
  return { state, codeChallenge: await codeChallengeOf(codeVerifier) };
}

/** Takes the state once: 400 `mailbox.oauth_state_invalid` when unknown, used or expired. */
export async function takeState(kv: KVNamespace, state: string, now: number): Promise<OAuthState> {
  const key = await keyOf(state);
  const text = await kv.get(key);
  if (text === null) throw new AppError(MAILBOX_ERRORS.stateInvalid);
  await kv.delete(key);
  const parsed = oauthStateSchema.safeParse(parseJson(text));
  if (!parsed.success || parsed.data.expiresAt <= now)
    throw new AppError(MAILBOX_ERRORS.stateInvalid);
  return parsed.data;
}
