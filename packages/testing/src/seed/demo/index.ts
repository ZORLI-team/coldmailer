/**
 * `@ce/testing/seed/demo`: the running example (InvoiceBot, the agency
 * persona, companies, contacts and threads) and the seed that writes it to
 * a local D1 database through the scoped repository (T-071). `pnpm seed:demo`
 * runs it against the database `pnpm dev` uses.
 */
export { parseSeedArgs, type SeedDemoArgs } from "./args.ts";
export {
  buildDemoData,
  DEMO_EPOCH,
  DEMO_SENDER,
  demoDataAt,
  demoIdFactory,
  type BuildDemoOptions,
} from "./build.ts";
export {
  demoWorkspaceId,
  seedDemoDatabase,
  type SeedDemoOptions,
  type SeedDemoResult,
} from "./seed.ts";
export {
  demoRawKey,
  demoRawMessage,
  seedDemoRawMessages,
  type DemoBlobWriter,
} from "./raw-messages.ts";
export { demoTarget, type DemoTarget } from "./target.ts";
export type * from "./types.ts";
export {
  DEMO_ACTOR,
  DEMO_NOT_STORED_YET,
  DEMO_WRITERS,
  ownershipWriter,
  workspaceWriter,
  type DemoWriteContext,
  type DemoWriter,
} from "./writers.ts";
