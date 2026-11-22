/**
 * What an adapter's contract test hands the shared suite: a way to build a
 * fresh fake provider with a connected mailbox and the adapter under test,
 * plus the controls the suite needs to play the outside world. The fakes in
 * @ce/testing (`createFakeGmail`, `createFakeMailServers`) offer each
 * control; the adapter's own contract test wires them up.
 */
import type { MailboxAdapter, MailProvider } from "../types.ts";

/** How the next provider call fails. */
export type ContractFailure = "unauthorized" | "rate_limited" | "unavailable";

export interface MailboxContractWorld {
  readonly adapter: MailboxAdapter;
  /** The connected mailbox's address. */
  readonly address: string;
  /** Tokens and passwords of this world; none may appear in an error or a result. */
  readonly secrets: readonly string[];
  /** Delivers a message from outside into the mailbox's inbox, as the provider would. */
  readonly deliver: (raw: string) => Promise<void>;
  /** The raw messages the provider accepted for sending, oldest first. */
  readonly submitted: () => Promise<string[]>;
  /** The raw messages in the mailbox's Sent folder, as the person's mail app shows them. */
  readonly sentFolder: () => Promise<string[]>;
  /** The provider's thread of the stored message with this Message-ID, or null. */
  readonly threadOf: (messageId: string) => Promise<string | null>;
  /** Makes every cursor issued so far unknown to the provider (history expiry, UIDVALIDITY change). */
  readonly expireCursors: () => Promise<void>;
  /** The next call the adapter makes to the provider fails this way. */
  readonly failNext: (failure: ContractFailure) => void;
  /** Connections or requests the adapter made without encryption. */
  readonly insecureConnections: () => number;
  /** Frees the fake, after the adapter is closed. */
  readonly close: () => Promise<void>;
}

export interface MailboxContractHarness {
  /** Names the describe block: "Gmail", "SMTP and IMAP". */
  readonly name: string;
  readonly provider: MailProvider;
  /** True when the provider keeps its own threads (Gmail, Graph): replies must land in them. */
  readonly providerThreads: boolean;
  setup(): Promise<MailboxContractWorld>;
}
