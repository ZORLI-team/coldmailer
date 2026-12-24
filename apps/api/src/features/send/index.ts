/**
 * The send interface (F-024): one `send` for everything that sends, with
 * an idempotency key per message, the mailbox, domain and suppression
 * checks, templates with named slots, signatures, the first-email lint,
 * pacing through the mailbox's coordinator, and every sent message stored
 * (raw in R2, row in D1, with its Message-ID). For the features that follow:
 *
 * - the sequence engine (T-039) sends each step with `purpose: "cold"`
 *   (`firstEmail` for step one) and retries `deferred` and retryable
 *   `failed` outcomes at their time with the same key;
 * - the inbox (T-036) sends approved replies with `purpose: "reply"`, the
 *   thread's headers, and the key `<draft>:<version>`;
 * - the inbound sync (T-031) matches replies by the stored Message-IDs;
 * - template and signature screens use `library.ts`.
 */
export { currentBaseUrl, sendContextFor, type SendBindings } from "./context.ts";
export { SEND_ERRORS } from "./errors.ts";
export {
  createTemplate,
  findTemplate,
  ownerKeyOf,
  setSignature,
  signatureFor,
  updateTemplate,
  type SignatureOwner,
  type SignatureRow,
  type TemplateRow,
} from "./library.ts";
export {
  outboundMessageSchema,
  rawKeyOf,
  SEND_BLOCK_REASONS,
  type OutboundMessage,
  type SendBlockReason,
  type SendOutcome,
} from "./model.ts";
export { setMailNetwork, type MailNetwork } from "./network.ts";
export { send, type SendContext } from "./send.ts";
export { mailboxPacing } from "./bounce-limits.ts";
export { sendingPolicy, sendingSection, type SendingPolicy } from "./settings.ts";
export { findByKey, findMessage, type MessageRow } from "./store.ts";
