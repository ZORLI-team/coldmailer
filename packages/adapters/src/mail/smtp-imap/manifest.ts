/**
 * The SMTP and IMAP adapter's manifest (docs/ARCHITECTURE.md, Adapters): a
 * mailbox adapter for any host that offers SMTP submission (465 with TLS,
 * 587 with STARTTLS) and IMAP (993 with TLS), signed in with the mailbox's
 * username and password from the vault. It may carry cold mail, replies and
 * notices (D-008). It has no settings: the servers come with the mailbox's
 * credentials (T-023) and the Sent folder is found on the server.
 */
import { z } from "zod";
import type { AdapterManifest } from "../../registry.ts";

export const smtpImapConfigSchema = z.strictObject({});
export type SmtpImapConfig = z.infer<typeof smtpImapConfigSchema>;

const manifest: AdapterManifest<"mailbox", SmtpImapConfig> = {
  id: "smtp-imap",
  kind: "mailbox",
  provider: "smtp",
  name: "SMTP and IMAP",
  configSchema: smtpImapConfigSchema,
  /** The vault entry T-023 saves (`mailbox.<id>.password`); the adapter is handed its value. */
  secrets: ["password"],
  scopes: [],
  allowedFor: ["cold", "replies", "notices"],
};
export const smtpImapManifest = Object.freeze(manifest);
