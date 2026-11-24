/**
 * The agent token secret (AC-F049-1): what signs and verifies the access
 * tokens agents carry. Derived from MASTER_KEY with HKDF under its own label
 * (D-024: no new variable to set), as unsubscribe tokens are, so it is the
 * same in every isolate and never stored. BuildBase never sees it. A new
 * MASTER_KEY makes every agent sign in again, which is safe.
 */
import { AppError } from "@ce/core/errors";
import { fromBase64, KEY_BYTES, toBase64 } from "../platform/vault/crypto.ts";
import { VAULT_ERRORS } from "../platform/vault/index.ts";

// An identifier, not the brand: it must not follow a rebrand (CR-120).
const SECRET_INFO = "coldmailer:mcp-agent-token:1";
const BITS_PER_BYTE = 8;

const secrets = new Map<string, Promise<string>>();

async function derive(raw: Uint8Array): Promise<string> {
  const base = await crypto.subtle.importKey("raw", new Uint8Array(raw), "HKDF", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: new Uint8Array(0),
      info: new TextEncoder().encode(SECRET_INFO),
    },
    base,
    KEY_BYTES * BITS_PER_BYTE,
  );
  return toBase64(new Uint8Array(bits));
}

/** The secret for agent tokens; refuses a missing or malformed MASTER_KEY. */
export function agentTokenSecret(masterKey: string | undefined): Promise<string> {
  const text = masterKey?.trim() ?? "";
  if (text === "") return Promise.reject(new AppError(VAULT_ERRORS.masterKeyMissing));
  const raw = fromBase64(text);
  if (raw === null || raw.length !== KEY_BYTES)
    return Promise.reject(new AppError(VAULT_ERRORS.masterKeyInvalid));
  const known = secrets.get(text);
  if (known !== undefined) return known;
  const derived = derive(raw);
  secrets.set(text, derived);
  return derived;
}
