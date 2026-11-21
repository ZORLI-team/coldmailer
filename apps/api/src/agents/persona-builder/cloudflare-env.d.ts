/**
 * The persona agent's bindings on `env` from `cloudflare:workers`
 * (apps/api/wrangler.jsonc), added by declaration merging: the agent's
 * Durable Object namespace, and Browser Run, which only the deployed
 * Worker (`staging`) has.
 */
declare namespace Cloudflare {
  interface Env {
    PERSONA_BUILDER: DurableObjectNamespace<import("./index.ts").PersonaBuilder>;
    BROWSER?: BrowserRun;
  }
}
