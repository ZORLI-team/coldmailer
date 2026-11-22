/**
 * Google-signed tokens, faked: an RS256 key pair made per fake, its JWKS
 * (served where Google publishes its certificates), and JWTs signed with it.
 * Pub/Sub push requests carry such a token (AC-F019-2), and the code
 * exchange answers an id token. The key is fake and lives only in memory.
 */
import { toBase64Url, textBytes } from "./headers.ts";

export const GOOGLE_ISSUER = "https://accounts.google.com";
/** RSA modulus length of the fake signing key. */
const KEY_BITS = 2048;

export interface GoogleSigner {
  /** The JWKS document Google serves at /oauth2/v3/certs. */
  jwks(): Promise<{ keys: Record<string, unknown>[] }>;
  sign(claims: Record<string, unknown>): Promise<string>;
}

async function generateKeys() {
  const pair = await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: KEY_BITS,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  );
  if (!("privateKey" in pair)) throw new Error("RSA key generation answered a single key");
  return { pair, kid: `fake-${crypto.randomUUID()}` };
}

export function createGoogleSigner(): GoogleSigner {
  let keys: ReturnType<typeof generateKeys> | null = null;
  const load = () => (keys ??= generateKeys());

  return {
    async jwks() {
      const { pair, kid } = await load();
      const jwk: object = await crypto.subtle.exportKey("jwk", pair.publicKey);
      return { keys: [{ ...jwk, kid, alg: "RS256", use: "sig" }] };
    },
    async sign(claims) {
      const { pair, kid } = await load();
      const header = toBase64Url(textBytes(JSON.stringify({ alg: "RS256", kid, typ: "JWT" })));
      const body = toBase64Url(textBytes(JSON.stringify(claims)));
      const signature = await crypto.subtle.sign(
        "RSASSA-PKCS1-v1_5",
        pair.privateKey,
        textBytes(`${header}.${body}`),
      );
      return `${header}.${body}.${toBase64Url(new Uint8Array(signature))}`;
    },
  };
}
