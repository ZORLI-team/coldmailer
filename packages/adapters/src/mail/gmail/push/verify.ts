/**
 * Verifies a Gmail push before anything else is read (AC-F019-2,
 * CL-SEC-03). Pub/Sub signs each push with a Google OIDC token in the
 * Authorization header: an RS256 JWT whose signature must match one of
 * Google's published keys, issued by Google, meant for this endpoint (`aud`
 * is the push endpoint's URL, Pub/Sub's default), unexpired, and naming a
 * verified Google service account. Anything else is `gmail.push_unverified`
 * and the push is ignored; the body is parsed only after this passes.
 */
import { AppError } from "@ce/core/errors";
import { MS_PER_SECOND } from "@ce/core/time";
import { z } from "zod";
import { fromBase64Url, textBytes } from "../base64.ts";
import { GMAIL_ERRORS } from "../errors.ts";
import { googleKey } from "./jwks.ts";

const ISSUERS = ["https://accounts.google.com", "accounts.google.com"];
const SERVICE_ACCOUNT = /^[^@\s]+@[^@\s]+\.gserviceaccount\.com$/;

const headerSchema = z.object({ alg: z.literal("RS256"), kid: z.string().min(1) });
const claimsSchema = z.object({
  iss: z.string(),
  aud: z.string(),
  email: z.string(),
  email_verified: z.literal(true),
  exp: z.number(),
  iat: z.number(),
});

export interface PushClaims {
  /** The service account the push subscription signs as. */
  readonly serviceAccount: string;
  /** When the token expires, in seconds since the epoch. */
  readonly expiresAt: number;
}

export interface PushVerification {
  /** The URL the push was sent to, without its query: the token's audience. */
  readonly audience: string;
  readonly fetch: typeof fetch;
  /** Milliseconds since the epoch. */
  now(): number;
}

function refuse(reason: string): never {
  throw new AppError(GMAIL_ERRORS.pushUnverified, { details: { reason } });
}

function jsonPart(part: string | undefined): unknown {
  const bytes = part === undefined ? null : fromBase64Url(part);
  if (bytes === null) return null;
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

async function signatureMatches(key: JsonWebKey, signed: string, signature: Uint8Array) {
  const algorithm = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
  const publicKey = await crypto.subtle.importKey("jwk", key, algorithm, false, ["verify"]);
  return crypto.subtle.verify(algorithm, publicKey, signature, textBytes(signed));
}

/** The push's verified claims; throws `gmail.push_unverified` otherwise. */
export async function verifyPushToken(
  authorization: string | null | undefined,
  options: PushVerification,
): Promise<PushClaims> {
  const token = /^Bearer\s+(\S+)$/.exec(authorization ?? "")?.[1];
  if (token === undefined) refuse("missing");
  const [head, body, sig] = token.split(".");
  const header = headerSchema.safeParse(jsonPart(head));
  const signature = sig === undefined ? null : fromBase64Url(sig);
  if (!header.success || signature === null || body === undefined) refuse("malformed");
  const now = options.now();
  const key = await googleKey(options.fetch, header.data.kid, now);
  if (key === null) refuse("unknown_key");
  if (!(await signatureMatches({ ...key, alg: "RS256", ext: true }, `${head}.${body}`, signature)))
    refuse("signature");
  const claims = claimsSchema.safeParse(jsonPart(body));
  if (!claims.success) refuse("claims");
  const { iss, aud, email, exp, iat } = claims.data;
  if (!ISSUERS.includes(iss)) refuse("issuer");
  if (aud !== options.audience) refuse("audience");
  if (!SERVICE_ACCOUNT.test(email)) refuse("service_account");
  const nowSeconds = now / MS_PER_SECOND;
  if (exp <= nowSeconds || iat > nowSeconds) refuse("expired");
  return { serviceAccount: email, expiresAt: exp };
}
