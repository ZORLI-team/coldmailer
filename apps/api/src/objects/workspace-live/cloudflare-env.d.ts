/**
 * The live updates binding on `env` from `cloudflare:workers`
 * (apps/api/wrangler.jsonc), added by declaration merging.
 */
declare namespace Cloudflare {
  interface Env {
    WORKSPACE_LIVE: DurableObjectNamespace<import("./index.ts").WorkspaceLive>;
  }
}
