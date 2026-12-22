/**
 * Hosted mode: proving the person reads the SMTP address they connect
 * (CR-139). A password that signs in to a host shows the person holds that
 * account, not that the account reads the address typed: a shared relay
 * account could otherwise send as anyone's address. So before a new address
 * is saved, one check email goes from the address to itself and the inbox is
 * searched for it over IMAP (ADDRESS_CHECK_SEARCHES, each after
 * ADDRESS_CHECK_SEARCH_DELAY_SECONDS); a match counts only when it carries
 * the email's subject and code, since the IMAP host is one the person names
 * (CR-144).
 *
 * The email carries a 6-digit code. When the search does not find it (a host
 * filter, a catch-all, slow delivery), the API answers 409
 * `mailbox.address_unproven` and the person sends the same form again with
 * the code. The code's SHA-256 is kept in D1 (`address_checks`, CR-144) for
 * ADDRESS_CHECK_CODE_MINUTES, keyed by the workspace, the person and the
 * address. Each try takes one of ADDRESS_CHECK_ATTEMPTS_MAX in one atomic
 * update, so parallel guesses cannot race past the limit; once they are
 * spent, or the code is used, it is gone. At most ADDRESS_CHECK_SENDS_MAX
 * check emails (each a new code) go out for one key in
 * ADDRESS_CHECK_SENDS_WINDOW_MINUTES; the rest answer 429
 * `mailbox.checks_limited`. The code and the email's text are never logged.
 */
import {
  ADDRESS_CHECK_ATTEMPTS_MAX,
  ADDRESS_CHECK_CODE_MINUTES,
  ADDRESS_CHECK_SEARCH_DELAY_SECONDS,
  ADDRESS_CHECK_SEARCHES,
  ADDRESS_CHECK_SENDS_MAX,
  ADDRESS_CHECK_SENDS_WINDOW_MINUTES,
  SMTP_CODE_DIGITS,
} from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { parseWith } from "@ce/core/validation";
import { addressChecks, and, eq, gt, increment, lt, lte, type ScopedRepository } from "@ce/db";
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
const MS_PER_MINUTE = SECONDS_PER_MINUTE * MS_PER_SECOND;
const CODE_RANGE = 10 ** SMTP_CODE_DIGITS;

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function keyOf(actor: Actor, address: string): Promise<string> {
  return sha256Hex(`${actor.workspaceId}\n${actor.userId}\n${address}`);
}

/** A uniform 6-digit code (rejection sampling keeps every code equally likely). */
function newCode(): string {
  const limit = Math.floor(2 ** 32 / CODE_RANGE) * CODE_RANGE;
  for (;;) {
    const [value = 0] = crypto.getRandomValues(new Uint32Array(1));
    if (value < limit) return String(value % CODE_RANGE).padStart(SMTP_CODE_DIGITS, "0");
  }
}

function repositoryOf(context: MailboxesContext, actor: Actor): ScopedRepository {
  return context.runtime.db.forWorkspace(actor.workspaceId);
}

/**
 * Starts a new check for `key` with `codeHash`, counting it against the
 * window: a first check inserts the row; a later one replaces the code and
 * its tries only while the window has room (one conditional update), else
 * answers 429.
 */
async function startCheck(
  db: ScopedRepository,
  key: string,
  codeHash: string,
  now: number,
): Promise<void> {
  const expiresAt = now + ADDRESS_CHECK_CODE_MINUTES * MS_PER_MINUTE;
  const [inserted] = await db.insert(
    addressChecks,
    { key, codeHash, attempts: 0, expiresAt, sends: 1, windowStartedAt: now },
    { ignoreConflicts: true },
  );
  if (inserted !== undefined) return;
  const fresh = { codeHash, attempts: 0, expiresAt };
  const byKey = eq(addressChecks.key, key);
  const windowStart = now - ADDRESS_CHECK_SENDS_WINDOW_MINUTES * MS_PER_MINUTE;
  // The window has passed: a new one starts with this email.
  const [restarted] = await db.update(
    addressChecks,
    { ...fresh, sends: 1, windowStartedAt: now },
    and(byKey, lte(addressChecks.windowStartedAt, windowStart)),
  );
  if (restarted !== undefined) return;
  // Within the window: one more email, while there is room.
  const [updated] = await db.update(
    addressChecks,
    { ...fresh, sends: increment(addressChecks.sends, 1) },
    and(byKey, lt(addressChecks.sends, ADDRESS_CHECK_SENDS_MAX)),
  );
  if (updated === undefined) throw new AppError(MAILBOX_ERRORS.checksLimited);
}

/** Ends the check for `key`: its code was used, or its email was found. */
async function endCheck(db: ScopedRepository, key: string): Promise<void> {
  await db.delete(addressChecks, eq(addressChecks.key, key));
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

/**
 * Checks a typed code. The try is taken first, in one update that holds only
 * while tries are left and the code works, so parallel guesses each take
 * one; a wrong one says how many are left, and the last ends the check.
 */
async function acceptCode(context: MailboxesContext, actor: Actor, key: string, code: string) {
  const db = repositoryOf(context, actor);
  const now = context.runtime.now();
  const [check] = await db.update(
    addressChecks,
    { attempts: increment(addressChecks.attempts, 1) },
    and(
      eq(addressChecks.key, key),
      lt(addressChecks.attempts, ADDRESS_CHECK_ATTEMPTS_MAX),
      gt(addressChecks.expiresAt, now),
    ),
  );
  if (check === undefined)
    throw new AppError(MAILBOX_ERRORS.codeInvalid, { details: { expired: true } });
  if ((await sha256Hex(`${key}\n${code}`)) === check.codeHash) {
    await endCheck(db, key);
    return;
  }
  const left = ADDRESS_CHECK_ATTEMPTS_MAX - check.attempts;
  throw new AppError(MAILBOX_ERRORS.codeInvalid, {
    details: { expired: false, attemptsLeft: Math.max(0, left) },
  });
}

/** Sends a check email with a new code and looks for it; asks for the code when not found. */
async function sendCheck(
  context: MailboxesContext,
  tester: MailServerTester,
  actor: Actor,
  key: string,
  request: CredentialTestRequest,
): Promise<void> {
  const db = repositoryOf(context, actor);
  const code = newCode();
  const minutes = ADDRESS_CHECK_CODE_MINUTES;
  await startCheck(db, key, await sha256Hex(`${key}\n${code}`), context.runtime.now());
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
    await endCheck(db, key);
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
  if (code !== null) await acceptCode(context, actor, key, code);
  else await sendCheck(context, tester, actor, key, request);
}
