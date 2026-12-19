/**
 * Connecting a mailbox with SMTP and IMAP credentials (AC-F018-3): only
 * SMTP_PORTS (465 with TLS, 587 with STARTTLS) and IMAP_PORTS (993 with TLS)
 * are accepted; both servers are signed in to through the SMTP and IMAP
 * adapter's tester before anything is saved; then the mailbox is connected
 * (or its owner reconnects it) with the password in the vault.
 *
 * In hosted mode a new address is proven too (`proof.ts`, CR-139): a check
 * email found over IMAP, or the code it carries. A reconnect of an address
 * the workspace already has is not checked again.
 */
import { IMAP_PORTS, SMTP_PORTS } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { parseWith } from "@ce/core/validation";
import { workerBilling } from "../../../platform/billing/index.ts";
import { isWorkspaceActive } from "../../../platform/provisioning/directory.ts";
import { connectMailbox, type Connected } from "../connect.ts";
import type { MailboxesContext } from "../context.ts";
import { MAILBOX_ERRORS } from "../errors.ts";
import { normalizeAddress, type Actor, type Visibility } from "../model.ts";
import { findByAddress } from "../store.ts";
import { proveAddress, refuseServer } from "./proof.ts";
import {
  credentialTestOutcomeSchema,
  type CredentialTestRequest,
  type MailServer,
  type MailServerTester,
} from "./tester.ts";

/** Submission with STARTTLS (RFC 6409); the other accepted ports speak TLS from the start. */
const SMTP_STARTTLS_PORT = 587;

export interface ServerInput {
  readonly host: string;
  readonly port: number;
}

export interface SmtpConnectRequest {
  readonly actor: Actor;
  readonly visibility: Visibility;
  readonly address: string;
  readonly displayName: string | null;
  /** The sign-in name; the address when the host uses it. */
  readonly username: string;
  readonly password: string;
  readonly smtp: ServerInput;
  readonly imap: ServerInput;
  /** Hosted mode: the check email's code, when the API asked for it. */
  readonly verificationCode?: string | null;
}

function serverOf(input: ServerInput): MailServer {
  return {
    host: input.host.trim().toLowerCase(),
    port: input.port,
    security: input.port === SMTP_STARTTLS_PORT ? "starttls" : "tls",
  };
}

/** Asks the tester to sign in to both servers; refuses with what failed where. */
async function test(
  context: MailboxesContext,
  request: CredentialTestRequest,
): Promise<MailServerTester> {
  const tester = context.testers.get();
  if (tester === null)
    throw new AppError(MAILBOX_ERRORS.providerUnavailable, { details: { provider: "smtp" } });
  let answer: unknown;
  try {
    answer = await tester.test(request);
  } catch (error) {
    throw new AppError(MAILBOX_ERRORS.providerFailed, { cause: error });
  }
  const outcome = parseWith(credentialTestOutcomeSchema, answer, {
    source: "mail server test",
    error: MAILBOX_ERRORS.providerFailed,
  });
  if (outcome.kind !== "ok") refuseServer(outcome, request);
  return tester;
}

/** Hosted mode, a new address: is it read by this account? (CR-139) */
async function needsProof(context: MailboxesContext, actor: Actor, address: string) {
  if ((await workerBilling().mode()) !== "hosted") return false;
  return (await findByAddress(context.runtime.db, actor.workspaceId, address)) === null;
}

export async function connectSmtp(
  context: MailboxesContext,
  request: SmtpConnectRequest,
): Promise<Connected> {
  const { smtp, imap, actor } = request;
  if (!SMTP_PORTS.includes(smtp.port) || !IMAP_PORTS.includes(imap.port))
    throw new AppError(MAILBOX_ERRORS.portNotAllowed, {
      details: { smtpPort: smtp.port, imapPort: imap.port },
    });
  if (!(await isWorkspaceActive(context.runtime.db, actor.workspaceId)))
    throw new AppError(MAILBOX_ERRORS.workspaceInactive);
  const address = normalizeAddress(request.address);
  const servers = { smtp: serverOf(smtp), imap: serverOf(imap) };
  const credentials: CredentialTestRequest = {
    address,
    username: request.username,
    password: request.password,
    ...servers,
  };
  const tester = await test(context, credentials);
  if (await needsProof(context, actor, address))
    await proveAddress(context, tester, actor, credentials, request.verificationCode ?? null);
  return connectMailbox(context, {
    actor,
    visibility: request.visibility,
    address,
    displayName: request.displayName,
    provider: "smtp",
    app: null,
    credential: {
      kind: "password",
      username: request.username,
      smtpHost: servers.smtp.host,
      smtpPort: servers.smtp.port,
      imapHost: servers.imap.host,
      imapPort: servers.imap.port,
    },
    secrets: { kind: "password", password: request.password },
  });
}
