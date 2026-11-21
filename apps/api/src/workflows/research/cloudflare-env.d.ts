/**
 * The ResearchWorkflow's binding on `env` from `cloudflare:workers`
 * (apps/api/wrangler.jsonc), added by declaration merging.
 */
declare namespace Cloudflare {
  interface Env {
    RESEARCH_WORKFLOW: Workflow<import("./params.ts").ResearchRunParams>;
  }
}
