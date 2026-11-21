/**
 * The contract suite's world controls over the fakes in @ce/testing, so each
 * adapter's contract test only adds its adapter, its secrets and `close`:
 * `gmailControls` for the Gmail adapter (T-025), `mailHostControls` for the
 * SMTP and IMAP adapter (T-026).
 */
import type { FakeGmail, FakeMailServers } from "@ce/testing";
import type { ContractFailure, MailboxContractWorld } from "../test/index.ts";

export type WorldControls = Omit<MailboxContractWorld, "adapter" | "secrets" | "close">;

const GMAIL_STATUS = { unauthorized: 401, rate_limited: 429, unavailable: 503 } as const;

export function gmailControls(gmail: FakeGmail, address: string): WorldControls {
  return {
    address,
    deliver: async (raw) => {
      await gmail.deliver(address, raw);
    },
    submitted: () => Promise.resolve(gmail.submitted(address)),
    sentFolder: () => Promise.resolve(gmail.labelled(address, "SENT")),
    threadOf: (messageId) =>
      Promise.resolve(gmail.findByMessageId(address, messageId)?.threadId ?? null),
    expireCursors: () => {
      gmail.expireHistory(address);
      return Promise.resolve();
    },
    failNext: (failure: ContractFailure) => {
      gmail.failNext(GMAIL_STATUS[failure]);
    },
    insecureConnections: () => gmail.requests.filter((request) => !request.secure).length,
  };
}

/** Sign-in and reading go through IMAP, so failures are played there. */
const IMAP_FAILURE = {
  unauthorized: "auth",
  rate_limited: "rate_limited",
  unavailable: "unavailable",
} as const;

export function mailHostControls(servers: FakeMailServers, address: string): WorldControls {
  return {
    address,
    deliver: async (raw) => {
      await servers.deliver(address, raw);
    },
    submitted: () => Promise.resolve(servers.submissions(address).map((entry) => entry.raw)),
    sentFolder: () =>
      Promise.resolve(servers.folder(address, "Sent").messages.map((message) => message.raw)),
    threadOf: () => Promise.resolve(null),
    expireCursors: () => {
      servers.changeUidValidity(address, "INBOX");
      servers.changeUidValidity(address, "Sent");
      return Promise.resolve();
    },
    failNext: (failure: ContractFailure) => {
      servers.failNext("imap", IMAP_FAILURE[failure]);
    },
    insecureConnections: () => servers.insecureConnections(),
  };
}
