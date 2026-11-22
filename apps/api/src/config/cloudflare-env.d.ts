/**
 * `env` from `cloudflare:workers` carries the bindings of wrangler.jsonc
 * (see `env.ts`). Kept in step with `WorkerBindings` by the bindings test.
 */
declare namespace Cloudflare {
  interface Env {
    DB: D1Database;
    BLOBS: R2Bucket;
    CACHE: KVNamespace;
    METRICS: AnalyticsEngineDataset;
    QUEUE_MAIL: Queue;
    QUEUE_AI: Queue;
    QUEUE_SEND: Queue;
    QUEUE_RESEARCH: Queue;
    QUEUE_TRACKING: Queue;
    QUEUE_DELIVERY: Queue;
    QUEUE_SYSTEM: Queue;
  }
}
