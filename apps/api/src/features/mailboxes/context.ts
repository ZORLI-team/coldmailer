/**
 * What the mailbox operations run with: the event runtime (database, clock,
 * ids, dispatch), the vault, a logger, the coordinators' namespace, KV for
 * the OAuth state, the provider connectors and the mail server tester, and
 * the redirect URI registered on the provider apps.
 */
import type { Logger } from "@ce/core/logger";
import type { EventRuntime } from "../../events/runtime.ts";
import type { MailboxCoordinator } from "../../objects/mailbox-coordinator/index.ts";
import type { Vault } from "../../platform/vault/index.ts";
import type { OAuthConnectors } from "./oauth/connector.ts";
import type { MailServerTesters } from "./smtp/tester.ts";

export interface MailboxesContext {
  readonly runtime: EventRuntime;
  readonly vault: Vault;
  readonly logger: Logger;
  readonly coordinators: DurableObjectNamespace<MailboxCoordinator>;
  readonly kv: KVNamespace;
  readonly connectors: OAuthConnectors;
  readonly testers: MailServerTesters;
  /** `<API>/v1/mailboxes/oauth/callback` (PROVIDER_APP_REDIRECT_PATH). */
  readonly redirectUri: string;
}
