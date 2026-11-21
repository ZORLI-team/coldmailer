/**
 * The coordinator's binding on `env` from `cloudflare:workers`
 * (apps/api/wrangler.jsonc), added by declaration merging.
 */
declare namespace Cloudflare {
  interface Env {
    MAILBOX_COORDINATOR: DurableObjectNamespace<import("./index.ts").MailboxCoordinator>;
  }
}
