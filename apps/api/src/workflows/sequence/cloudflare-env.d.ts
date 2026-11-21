/**
 * The SequenceWorkflow's binding on `env` from `cloudflare:workers`
 * (apps/api/wrangler.jsonc), added by declaration merging.
 */
declare namespace Cloudflare {
  interface Env {
    SEQUENCE_WORKFLOW: Workflow<import("../../features/sequences/runs.ts").SequenceRunParams>;
  }
}
