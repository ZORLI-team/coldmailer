/**
 * A fake mail host (SMTP on 465 and 587, IMAP on 993) with one account and
 * the SMTP and IMAP adapter over it, for the adapter's tests and its
 * contract harness. Fake values only; no real mail server is reached (the
 * fake answers its own host names in memory).
 */
import {
  createFakeMailServers,
  FakeClock,
  FAKE_IMAPS_PORT,
  FAKE_SMTPS_PORT,
  type FakeMailServers,
} from "@ce/testing";
import { mailHostControls } from "../../contract/fixtures/fake-worlds.ts";
import type { MailboxContractHarness, MailboxContractWorld } from "../../contract/test/index.ts";
import type { MailServerAddress, TcpConnect } from "../../contract/types.ts";
import { createSmtpImapAdapter, type SmtpImapMailboxAdapter } from "../adapter.ts";

export const SAM = "sam@trybrightside.example";
export const PASSWORD = "fake-app-password-7f3a";
export const START = Date.UTC(2026, 10, 16, 9);

export interface SmtpImapWorld extends MailboxContractWorld {
  readonly adapter: SmtpImapMailboxAdapter;
  readonly servers: FakeMailServers;
  readonly clock: FakeClock;
  readonly smtp: MailServerAddress;
  readonly imap: MailServerAddress;
  /** The fake host's `connect()`. */
  readonly connect: TcpConnect;
}

export interface WorldOptions {
  /** The SMTP server: 465 with TLS (the default) or 587 with STARTTLS. */
  readonly smtpPort?: number;
  /** The account's password, which the adapter is given too. */
  readonly password?: string;
}

export function smtpImapWorld(options: WorldOptions = {}): SmtpImapWorld {
  const clock = new FakeClock(START);
  const servers = createFakeMailServers({ clock });
  servers.addAccount({ address: SAM, password: options.password ?? PASSWORD });
  const smtpPort = options.smtpPort ?? FAKE_SMTPS_PORT;
  const smtp: MailServerAddress = {
    host: servers.smtpHost,
    port: smtpPort,
    security: smtpPort === FAKE_SMTPS_PORT ? "tls" : "starttls",
  };
  const imap: MailServerAddress = {
    host: servers.imapHost,
    port: FAKE_IMAPS_PORT,
    security: "tls",
  };
  const connect: TcpConnect = (address, connectOptions) => servers.connect(address, connectOptions);
  const adapter = createSmtpImapAdapter({
    mailbox: { id: "mbx_fake", address: SAM },
    config: {},
    credentials: {
      kind: "password",
      username: SAM,
      password: options.password ?? PASSWORD,
      smtp,
      imap,
    },
    fetch: () => Promise.reject(new Error("SMTP and IMAP never call HTTP")),
    connect,
    now: () => clock.now(),
  });
  return {
    ...mailHostControls(servers, SAM),
    adapter,
    servers,
    clock,
    smtp,
    imap,
    connect,
    secrets: [options.password ?? PASSWORD],
    close: () => Promise.resolve(),
  };
}

export function smtpImapHarness(options: WorldOptions = {}): MailboxContractHarness {
  return {
    name: "SMTP and IMAP",
    provider: "smtp",
    providerThreads: false,
    setup: () => Promise.resolve(smtpImapWorld(options)),
  };
}
