/**
 * The R2 bucket as jobs and handlers reach it, and the prefixes under which
 * one workspace's objects are kept: `<prefix><workspace>/…`. A new prefix is
 * added here, and an archived workspace's purge then empties it too.
 */
import { workerEnv } from "./worker-env.ts";

export const WORKSPACE_BLOBS = Object.freeze({
  /** Raw mail (`raw/<workspace>/<message>.eml`). */
  raw: "raw/",
  /** The parts of a large import that are still to come (CR-232). */
  imports: "imports/",
  /** Workspace exports (F-052). */
  exports: "exports/",
  /** Events that left the database (CR-231). */
  events: "events/",
});

/** Where a job gets the bucket; a test stands in for it. */
export interface BlobsSource {
  readonly blobs: () => Promise<R2Bucket>;
}

export const workerBlobs: BlobsSource = Object.freeze({
  blobs: async () => (await workerEnv()).BLOBS,
});
