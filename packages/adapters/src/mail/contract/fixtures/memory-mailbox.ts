/**
 * A reference mailbox adapter over an in-memory mailbox, used only to test
 * the contract suite itself: the conforming adapter must pass every check,
 * and each `flaw` must make the check that guards against it fail. The real
 * adapters (T-025, T-026, T-056) run the same suite against the fakes in
 * @ce/testing.
 */
import { AppError } from "@ce/core/errors";
import { MAIL_ERRORS } from "../errors.ts";
import { renderMime } from "../mime.ts";
import type {
  ChangeBatch,
  FetchedMail,
  MailboxAdapter,
  MailFolder,
  OutgoingMail,
  ThreadLocator,
} from "../types.ts";
import { outgoingMailSchema } from "../types.ts";
import type {
  ContractFailure,
  MailboxContractHarness,
  MailboxContractWorld,
} from "../test/index.ts";
import { readMessage } from "../test/index.ts";

/** Ways the reference adapter can break the contract on purpose. */
export type MemoryFlaw =
  | "reads-history"
  | "drops-thread-headers"
  | "no-sent-copy"
  | "sent-as-inbox"
  | "leaks-secret"
  | "never-expires"
  | "ignores-limit"
  | "trusts-input"
  | "plaintext";

interface Stored {
  seq: number;
  id: string;
  threadId: string;
  folder: MailFolder;
  raw: string;
  messageId: string;
  related: string[];
  receivedAt: string;
}

const PASSWORD = "memory-password-not-real";
const ADDRESS = "sam@sender.example";
const NOW = Date.UTC(2026, 10, 16, 10);
const FAILURES: Record<ContractFailure, (typeof MAIL_ERRORS)[keyof typeof MAIL_ERRORS]> = {
  unauthorized: MAIL_ERRORS.unauthorized,
  rate_limited: MAIL_ERRORS.rateLimited,
  unavailable: MAIL_ERRORS.unavailable,
};

export function memoryHarness(flaw: MemoryFlaw | null = null): MailboxContractHarness {
  return {
    name: flaw === null ? "Memory" : `Memory (${flaw})`,
    provider: "google",
    providerThreads: true,
    setup: () => Promise.resolve(memoryWorld(flaw)),
  };
}

function memoryWorld(flaw: MemoryFlaw | null): MailboxContractWorld {
  const stored: Stored[] = [];
  const submissions: string[] = [];
  let seq = 0;
  let epoch = 1;
  let failure: ContractFailure | null = null;
  let insecure = 0;

  async function store(raw: string, folder: MailFolder, threadHint: string | null) {
    const read = await readMessage(raw);
    const related = [read.inReplyTo ?? "", ...read.references].filter(Boolean);
    const known = stored.find((m) => related.includes(m.messageId));
    seq += 1;
    const threadId =
      (threadHint && stored.some((m) => m.threadId === threadHint) ? threadHint : null) ??
      known?.threadId ??
      `t${seq}`;
    const entry: Stored = {
      seq,
      id: `m${seq}`,
      threadId,
      folder,
      raw,
      messageId: read.messageId ?? "",
      related,
      receivedAt: new Date(NOW + seq).toISOString(),
    };
    stored.push(entry);
    return entry;
  }

  /** One call to the provider: counts plaintext, and fails as scripted. */
  function call(): Promise<void> {
    if (flaw === "plaintext") insecure += 1;
    const pending = failure;
    failure = null;
    if (pending === null) return Promise.resolve();
    const secret = flaw === "leaks-secret" ? ` (password ${PASSWORD})` : "";
    return Promise.reject(new AppError(FAILURES[pending], { message: `Refused${secret}` }));
  }

  const fetched = (m: Stored): FetchedMail => ({
    providerMessageId: m.id,
    providerThreadId: m.threadId,
    folder: flaw === "sent-as-inbox" ? "inbox" : m.folder,
    receivedAt: m.receivedAt,
    raw: new TextEncoder().encode(m.raw),
  });
  const cursorNow = () => `${epoch}:${flaw === "reads-history" ? 0 : seq}`;

  const adapter: MailboxAdapter = {
    provider: "google",
    verify: () => call(),
    async send(input: OutgoingMail) {
      const mail = flaw === "trusts-input" ? input : outgoingMailSchema.parse(input);
      await call();
      const shown =
        flaw === "drops-thread-headers" ? { ...mail, inReplyTo: null, references: [] } : mail;
      const raw =
        flaw === "trusts-input"
          ? `Message-ID: ${mail.messageId}\r\nSubject: ${mail.subject}\r\n\r\n${mail.text}\r\n`
          : renderMime(shown, { date: NOW });
      submissions.push(raw);
      const entry = await store(raw, "sent", mail.providerThreadId);
      if (flaw === "no-sent-copy") stored.splice(stored.indexOf(entry), 1);
      return {
        messageId: mail.messageId,
        providerMessageId: entry.id,
        providerThreadId: entry.threadId,
        sentAt: new Date(NOW).toISOString(),
      };
    },
    currentPosition: async () => {
      await call();
      return cursorNow();
    },
    async readChanges(cursor, { limit }): Promise<ChangeBatch> {
      await call();
      const [cursorEpoch, cursorSeq] = cursor.split(":").map(Number);
      if (cursorEpoch !== epoch && flaw !== "never-expires") return { kind: "expired" };
      const after = stored.filter((m) => m.seq > (cursorSeq ?? 0));
      const page = flaw === "ignores-limit" ? after : after.slice(0, limit);
      const last = page.at(-1)?.seq ?? cursorSeq ?? 0;
      return {
        kind: "changes",
        messages: page.map(fetched),
        cursor: `${epoch}:${last}`,
        more: page.length < after.length,
      };
    },
    async resync(threads: readonly ThreadLocator[]) {
      await call();
      const ids = new Set(threads.flatMap((t) => t.messageIds));
      const threadIds = new Set(threads.flatMap((t) => t.providerThreadId ?? []));
      const inThreads = stored.filter(
        (m) =>
          threadIds.has(m.threadId) || ids.has(m.messageId) || m.related.some((r) => ids.has(r)),
      );
      return { messages: inThreads.map(fetched), cursor: cursorNow() };
    },
    close: () => Promise.resolve(),
  };

  return {
    adapter,
    address: ADDRESS,
    secrets: [PASSWORD],
    deliver: async (raw) => {
      await store(raw, "inbox", null);
    },
    submitted: () => Promise.resolve([...submissions]),
    sentFolder: () => Promise.resolve(stored.filter((m) => m.folder === "sent").map((m) => m.raw)),
    threadOf: (messageId) =>
      Promise.resolve(stored.find((m) => m.messageId === messageId)?.threadId ?? null),
    expireCursors: () => {
      epoch += 1;
      return Promise.resolve();
    },
    failNext: (next) => void (failure = next),
    insecureConnections: () => insecure,
    close: () => Promise.resolve(),
  };
}
