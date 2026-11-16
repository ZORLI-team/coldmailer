/**
 * Unsubscribe links for the browser checks and screenshots (F-023): a
 * `/u/{token}` link signed with the stack's fake MASTER_KEY in the token
 * form the API documents (apps/api/src/features/suppression/token.ts), as
 * the send interface will put it in a cold email's List-Unsubscribe header,
 * and the suppression rows of the stack's local D1. No mail is sent.
 */
import { spawnSync } from "node:child_process";
import { webcrypto } from "node:crypto";
import { fileURLToPath } from "node:url";
import type { Stack } from "./stack.ts";

const API_DIR = fileURLToPath(new URL("../../api", import.meta.url));
const KEY_INFO = "coldmailer:unsubscribe-token:1";
const NO_MESSAGE = "-";

function base64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64url");
}

/** A signed `/u/{token}` link to the stack's API for `address`, from `workspaceId`. */
export async function unsubscribeLink(
  stack: Pick<Stack, "apiOrigin" | "masterKey">,
  workspaceId: string,
  address: string,
  messageId: string | null = null,
): Promise<string> {
  const { subtle } = webcrypto;
  const hash = new Uint8Array(
    await subtle.digest("SHA-256", new TextEncoder().encode(address.trim().toLowerCase())),
  );
  const base = await subtle.importKey(
    "raw",
    Buffer.from(stack.masterKey, "base64"),
    "HKDF",
    false,
    ["deriveKey"],
  );
  const key = await subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: Buffer.from(KEY_INFO) },
    base,
    { name: "HMAC", hash: "SHA-256", length: 256 },
    false,
    ["sign"],
  );
  const payload = ["1", workspaceId, base64Url(hash), messageId ?? NO_MESSAGE].join(".");
  const signature = new Uint8Array(await subtle.sign("HMAC", key, Buffer.from(payload)));
  return `${stack.apiOrigin}/u/${payload}.${base64Url(signature)}`;
}

/** The reasons of every suppression row in the stack's local D1. */
export function suppressionReasons(stack: Pick<Stack, "statePath">): string[] {
  const run = spawnSync(
    "pnpm",
    ["exec", "wrangler", "d1", "execute", "DB", "--local", "--env", "dev", "--json"].concat([
      "--persist-to",
      stack.statePath,
      "--command",
      "select reason from suppressions order by suppressed_at",
    ]),
    { cwd: API_DIR, encoding: "utf8", env: { ...process.env, WRANGLER_SEND_METRICS: "false" } },
  );
  if (run.status !== 0) throw new Error(`reading suppressions failed:\n${run.stdout}${run.stderr}`);
  const [result] = JSON.parse(run.stdout) as { results: { reason: string }[] }[];
  return (result?.results ?? []).map((row) => row.reason);
}
