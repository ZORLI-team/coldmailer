/**
 * `@ce/adapters`: the adapter registry and the mail adapter contract. The
 * API builds adapters through the registry; provider calls happen only in
 * this package (docs/ARCHITECTURE.md).
 */
export * from "./mail/contract/index.ts";
export * from "./registry.ts";
