/** Bindings of the Workers tests (vitest.workers.config.ts). */
declare namespace Cloudflare {
  interface Env {
    DB: D1Database;
    EMPTY_DB: D1Database;
    TEST_MIGRATIONS: import("cloudflare:test").D1Migration[];
  }
}
