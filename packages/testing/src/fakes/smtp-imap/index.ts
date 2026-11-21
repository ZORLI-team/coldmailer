/**
 * `@ce/testing/fakes/smtp-imap`: an in-memory mail host with an SMTP
 * submission server (465 with TLS, 587 with STARTTLS) and an IMAP server
 * (993 with TLS). Pass `fake.connect` where Workers would pass `connect`
 * from `cloudflare:sockets`; it answers only the fake's own host names and
 * ports, so a test can never reach a real mail server.
 */
import type { Clock } from "../../clock/index.ts";
import { systemClock } from "../../clock/index.ts";
import { bytesText, textBytes } from "../gmail/headers.ts";
import type { FakeMailFailure, MailHostCore, MailServerKind } from "./core.ts";
import { imapSession } from "./imap-session.ts";
import { smtpSession } from "./smtp-session.ts";
import type {
  FakeSocket,
  FakeSocketAddress,
  FakeSocketOptions,
  SecureTransport,
  Session,
  Wire,
} from "./socket.ts";
import { openFakeSocket } from "./socket.ts";
import {
  addMailAccount,
  appendMessage,
  emptyMailHost,
  findFolder,
  resetUidValidity,
} from "./state.ts";

export type { FakeMailFailure, MailServerKind } from "./core.ts";
export type {
  FakeSocket,
  FakeSocketAddress,
  FakeSocketOptions,
  SecureTransport,
} from "./socket.ts";
export type { ImapFolder, ImapMessage, MailAccount, Submission } from "./state.ts";

/** Ports by protocol fact: SMTP over TLS, SMTP submission with STARTTLS, IMAP over TLS. */
export const FAKE_SMTPS_PORT = 465;
export const FAKE_SUBMISSION_PORT = 587;
export const FAKE_IMAPS_PORT = 993;
export const FAKE_SMTP_HOST = "smtp.fake-mail.test";
export const FAKE_IMAP_HOST = "imap.fake-mail.test";

export interface ConnectionRecord {
  readonly hostname: string;
  readonly port: number;
  readonly secureTransport: SecureTransport;
  upgraded: boolean;
}

export interface FakeMailServersOptions {
  clock?: Clock;
  smtpHost?: string;
  imapHost?: string;
}

export interface FolderView {
  readonly uidValidity: number;
  readonly uidNext: number;
  readonly messages: { uid: number; flags: string[]; raw: string }[];
}

export interface FakeMailServers {
  /** Workers' `connect()`, answered in memory. */
  connect(address: FakeSocketAddress | string, options?: FakeSocketOptions): FakeSocket;
  readonly smtpHost: string;
  readonly imapHost: string;
  addAccount(input: { address: string; password: string; username?: string }): void;
  /** Delivers a message from outside into a folder of the account (INBOX by default). */
  deliver(address: string, raw: string | Uint8Array, folder?: string): Promise<{ uid: number }>;
  folder(address: string, name: string): FolderView;
  /** Messages accepted over SMTP, oldest first, from one sender or all. */
  submissions(from?: string): { from: string; recipients: string[]; raw: string }[];
  /** Gives the folder a new UIDVALIDITY and renumbers its UIDs (AC-F020-2). */
  changeUidValidity(address: string, folder?: string): void;
  /** The next matching session or command fails this way. */
  failNext(server: MailServerKind, kind: FakeMailFailure): void;
  /** Every connection opened, in order. */
  readonly connections: ConnectionRecord[];
  /** Plaintext connections, plus credentials or mail offered before TLS (AC-F020-1). */
  insecureConnections(): number;
}

export function createFakeMailServers(options: FakeMailServersOptions = {}): FakeMailServers {
  const core: MailHostCore = {
    state: emptyMailHost(),
    clock: options.clock ?? systemClock,
    smtpHost: options.smtpHost ?? FAKE_SMTP_HOST,
    imapHost: options.imapHost ?? FAKE_IMAP_HOST,
    failures: [],
    insecure: 0,
  };
  const connections: ConnectionRecord[] = [];
  const account = (address: string) => {
    const found = core.state.accounts.get(address.toLowerCase());
    if (!found) throw new Error(`The fake mail host has no account ${address}.`);
    return found;
  };
  const folderOf = (address: string, name: string) => {
    const found = findFolder(account(address), name);
    if (!found) throw new Error(`The fake mail host has no folder ${name}.`);
    return found;
  };

  /** Which session answers, given where the client connected and how it encrypts. */
  const sessionFor = (
    hostname: string,
    port: number,
    transport: SecureTransport,
  ): ((wire: Wire) => Session) | null => {
    const implicit = port === FAKE_SMTPS_PORT || port === FAKE_IMAPS_PORT;
    const smtp =
      hostname === core.smtpHost && (port === FAKE_SMTPS_PORT || port === FAKE_SUBMISSION_PORT);
    const imap = hostname === core.imapHost && port === FAKE_IMAPS_PORT;
    if (!smtp && !imap) return null;
    // A TLS port read as plaintext, or plaintext read as TLS: the handshake fails and the server hangs up.
    const mismatch = implicit ? transport !== "on" : transport === "on";
    if (mismatch)
      return (wire) => ({
        start: () => {
          wire.end();
        },
        receive: () => undefined,
      });
    return imap ? (wire) => imapSession(core, wire) : (wire) => smtpSession(core, wire);
  };

  return {
    connect(address, connectOptions = {}) {
      const target =
        typeof address === "string"
          ? { hostname: address.split(":")[0] ?? "", port: Number(address.split(":")[1]) }
          : address;
      const transport = connectOptions.secureTransport ?? "off";
      const record: ConnectionRecord = { ...target, secureTransport: transport, upgraded: false };
      connections.push(record);
      if (transport === "off") core.insecure += 1;
      return openFakeSocket(
        target,
        transport,
        sessionFor(target.hostname, target.port, transport),
        () => {
          record.upgraded = true;
        },
      );
    },
    smtpHost: core.smtpHost,
    imapHost: core.imapHost,
    addAccount: (input) => void addMailAccount(core.state, input),
    async deliver(address, raw, folder = "INBOX") {
      const bytes = typeof raw === "string" ? textBytes(raw) : raw;
      const message = await appendMessage(folderOf(address, folder), bytes, core.clock.now());
      return { uid: message.uid };
    },
    folder(address, name) {
      const found = folderOf(address, name);
      return {
        uidValidity: found.uidValidity,
        uidNext: found.uidNext,
        messages: found.messages.map((m) => ({
          uid: m.uid,
          flags: [...m.flags],
          raw: bytesText(m.raw),
        })),
      };
    },
    submissions: (from) =>
      core.state.submissions
        .filter((entry) => from === undefined || entry.from === from.toLowerCase())
        .map((entry) => ({
          from: entry.from,
          recipients: [...entry.recipients],
          raw: bytesText(entry.raw),
        })),
    changeUidValidity: (address, folder = "INBOX") => {
      resetUidValidity(core.state, folderOf(address, folder));
    },
    failNext: (server, kind) => void core.failures.push({ server, kind }),
    connections,
    insecureConnections: () => core.insecure,
  };
}
