/**
 * `env` from `cloudflare:workers` carries the bindings of wrangler.jsonc
 * and the variables and secrets a person may set (see `env.ts`). Kept in step
 * with `WorkerEnv` by the bindings test.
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
    API_BASE_URL?: string;
    APP_ORIGINS?: string;
    BUILDBASE_ORG_ID?: string;
    BUILDBASE_CLIENT_ID?: string;
    SEND_RECIPIENT_ALLOWLIST?: string;
    MASTER_KEY?: string;
    SETUP_TOKEN?: string;
  }
}
