/**
 * The Gmail adapter's manifest (docs/ARCHITECTURE.md, Adapters): a mailbox
 * adapter for Google mailboxes, signed in through a provider app (F-017)
 * with the scopes below, which may carry cold mail, replies and notices
 * (D-008). Its one setting is the provider app's optional Pub/Sub topic:
 * without it the mailbox is polled, with it Gmail pushes (D-009).
 */
import { z } from "zod";
import type { AdapterManifest } from "../../registry.ts";

/** Read (history, threads, messages, watch) and send: a mailbox needs both. */
export const GMAIL_MAIL_SCOPES = Object.freeze([
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/gmail.send",
]);

/** All that is asked for: the mail, and the account's address and name. */
export const GMAIL_SCOPES = Object.freeze([...GMAIL_MAIL_SCOPES, "openid", "email", "profile"]);

export const PUBSUB_TOPIC = /^projects\/[^/]+\/topics\/[^/]+$/;

export const gmailConfigSchema = z.strictObject({
  /** `projects/<project>/topics/<topic>` when the provider app turned push on, else null. */
  pushTopic: z.string().regex(PUBSUB_TOPIC).nullable(),
});
export type GmailConfig = z.infer<typeof gmailConfigSchema>;

const manifest: AdapterManifest<"mailbox", GmailConfig> = {
  id: "gmail",
  kind: "mailbox",
  provider: "google",
  name: "Gmail",
  configSchema: gmailConfigSchema,
  /** The coordinator's token entries (T-022); the adapter reads them only through `accessToken()`. */
  secrets: ["access_token", "refresh_token"],
  scopes: GMAIL_SCOPES,
  allowedFor: ["cold", "replies", "notices"],
};
export const gmailManifest = Object.freeze(manifest);
