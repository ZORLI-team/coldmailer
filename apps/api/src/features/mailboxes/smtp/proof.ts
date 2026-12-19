/**
 * Hosted mode: proving the person reads the SMTP address they connect
 * (CR-139). A password that signs in to a host shows the person holds that
 * account, not that the account reads the address typed: a shared relay
 * account could otherwise send as anyone's address. So before a new address
 * is saved, one check email goes from the address to itself and the inbox is
 * searched for it over IMAP (ADDRESS_CHECK_SEARCHES, each after
 * ADDRESS_CHECK_SEARCH_DELAY_SECONDS).
 *
 * The email carries a 6-digit code. When the search does not find it (a host
 * filter, a catch-all, slow delivery), the API answers 409
 * `mailbox.address_unproven` and the person sends the same form again with
 * the code. The code's SHA-256 is kept in KV for ADDRESS_CHECK_CODE_MINUTES,
 * keyed by the workspace, the person and the address, and accepts at most
 * ADDRESS_CHECK_ATTEMPTS_MAX wrong tries; then, or once it is used, it is
 * gone and connecting without a code sends a new one. The code and the
 * email's text are never logged.
 */
import {
  ADDRESS_CHECK_ATTEMPTS_MAX,
  ADDRESS_CHECK_CODE_MINUTES,
  ADDRESS_CHECK_SEARCHES,
  ADDRESS_CHECK_SEARCH_DELAY_SECONDS,
} from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { parseWith } from "@ce/core/validation";
import { z } from "zod";
import type { MailboxesContext } from "../context.ts";
import { MAILBOX_ERRORS } from "../errors.ts";
import type { Actor } from "../model.ts";
import {
  addressProofOutcomeSchema,
  type CredentialTestRequest,
  type MailServerTester,
} from "./tester.ts";

const SECONDS_PER_MINUTE = 60;
const MS_PER_SECOND = 1000;
const CODE_DIGITS = 6;
const CODE_RANGE = 10 ** CODE_DIGITS;
const KEY_PREFIX = "address_check:";

const checkSchema = z.strictObject({
  codeHash: z.string().min(1),
  attempts: z.number().int().min(0),
  expiresAt: z.number().int(),
});
type Check = z.infer<typeof checkSchema>;

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function keyOf(actor: Actor, address: string): Promise<string> {
  return `${KEY_PREFIX}${await sha256Hex(`${actor.workspaceId}\n${actor.userId}\n${address}`)}`;
}

/** A uniform 6-digit code (rejection sampling keeps every code equally likely). */
function newCode(): string {
  const limit = Math.floor(2 ** 32 / CODE_RANGE) * CODE_RANGE;
  for (;;) {
    const [value = 0] = crypto.getRandomValues(new Uint32Array(1));
    if (value < limit) return String(value % CODE_RANGE).padStart(CODE_DIGITS, "0");
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function readCheck(kv: KVNamespace, key: string, now: number): Promise<Check | null> {
  const text = await kv.get(key);
  if (text === null) return null;
  const parsed = checkSchema.safeParse(parseJson(text));
  return parsed.success && parsed.data.expiresAt > now ? parsed.data : null;
}

async function saveCheck(kv: KVNamespace, key: string, check: Check, now: number): Promise<void> {
  const ttl = Math.max(SECONDS_PER_MINUTE, Math.ceil((check.expiresAt - now) / MS_PER_SECOND));
  await kv.put(key, JSON.stringify(check), { expirationTtl: ttl });
}

/** Refuses a sign-in the server turned away, naming the server. */
export function refuseServer(
  outcome: { kind: "refused" | "unreachable"; server: "smtp" | "imap" },
  request: CredentialTestRequest,
): never {
  if (outcome.kind === "refused")
    throw new AppError(MAILBOX_ERRORS.credentialsRefused, { details: { server: outcome.server } });
  const server = request[outcome.server];
  throw new AppError(MAILBOX_ERRORS.serverUnreachable, {
    details: { server: outcome.server, host: server.host, port: server.port },
  });
}

/** Checks a typed code; a wrong one counts, and the last wrong one ends the check. */
async function acceptCode(context: MailboxesContext, key: string, code: string): Promise<void> {
  const now = context.runtime.now();
  const check = await readCheck(context.kv, key, now);
  if (check === null)
    throw new AppError(MAILBOX_ERRORS.codeInvalid, { details: { expired: true } });
  if ((await sha256Hex(`${key}\n${code}`)) === check.codeHash) {
    await context.kv.delete(key);
    return;
  }
  const attempts = check.attempts + 1;
  const left = ADDRESS_CHECK_ATTEMPTS_MAX - attempts;
  if (left <= 0) await context.kv.delete(key);
  else await saveCheck(context.kv, key, { ...check, attempts }, now);
  throw new AppError(MAILBOX_ERRORS.codeInvalid, {
    details: { expired: false, attemptsLeft: Math.max(0, left) },
  });
}

/** Sends a check email with a new code and looks for it; asks for the code when not found. */
async function sendCheck(
  context: MailboxesContext,
  tester: MailServerTester,
  key: string,
  request: CredentialTestRequest,
): Promise<void> {
  const now = context.runtime.now();
  const code = newCode();
  const minutes = ADDRESS_CHECK_CODE_MINUTES;
  const expiresAt = now + minutes * SECONDS_PER_MINUTE * MS_PER_SECOND;
  await saveCheck(
    context.kv,
    key,
    { codeHash: await sha256Hex(`${key}\n${code}`), attempts: 0, expiresAt },
    now,
  );
  const domain = request.address.slice(request.address.lastIndexOf("@") + 1);
  let answer: unknown;
  try {
    answer = await tester.prove({
      ...request,
      messageId: `address-check-${crypto.randomUUID()}@${domain}`,
      subject: `Mailbox check code ${code}`,
      text:
        `This email checks that you can read ${request.address}, which is being connected ` +
        `to send cold email. If the app asks for a code, enter ${code}. It works for ` +
        `${minutes} minutes. If you did not connect this address, ignore this email.`,
      searches: ADDRESS_CHECK_SEARCHES,
      searchDelayMs: ADDRESS_CHECK_SEARCH_DELAY_SECONDS * MS_PER_SECOND,
    });
  } catch (error) {
    throw new AppError(MAILBOX_ERRORS.providerFailed, { cause: error });
  }
  const outcome = parseWith(addressProofOutcomeSchema, answer, {
    source: "mail address check",
    error: MAILBOX_ERRORS.providerFailed,
  });
  if (outcome.kind === "found") {
    await context.kv.delete(key);
    return;
  }
  if (outcome.kind === "not_found")
    throw new AppError(MAILBOX_ERRORS.addressUnproven, {
      details: { codeMinutes: minutes },
    });
  refuseServer(outcome, request);
}

/** Proves `request.address` is read by this account, by the check email or its code. */
export async function proveAddress(
  context: MailboxesContext,
  tester: MailServerTester,
  actor: Actor,
  request: CredentialTestRequest,
  code: string | null,
): Promise<void> {
  const key = await keyOf(actor, request.address);
  if (code !== null) await acceptCode(context, key, code);
  else await sendCheck(context, tester, key, request);
}
