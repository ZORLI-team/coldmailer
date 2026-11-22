/**
 * BuildBase Collections (F-035), read with the SDK's server client
 * (`createServerClient` from `@buildbase/sdk/server`) and the service
 * credential: the org API token as the Bearer, as the SDK sends it (CR-065).
 * Collections are the organisation's own content, the same for every
 * workspace, so one copy serves them all.
 *
 * Every read is cached in the Worker's KV namespace (`kvCache`), shared by
 * every isolate: a fresh entry costs nothing, a stale one is revalidated
 * with its ETag, and while BuildBase is down the last good copy is served
 * (the SDK's `staleOnError`). BuildBase's own `Cache-Control: max-age`
 * wins; `freshSeconds` applies when it names none. Keys carry the
 * organisation's id, so a new organisation never reads another's copy.
 *
 * A collection the organisation has not created is empty. A 401 or 403 is
 * `buildbase.api_token_refused` (the cached token is forgotten); no answer,
 * another refusal or an answer we cannot read is `dependency.unavailable`.
 * Records are parsed with zod; archived ones are left out by the SDK.
 */
import { BuildBaseContentError, createServerClient, kvCache } from "@buildbase/sdk/server";
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Logger } from "@ce/core/logger";
import { z } from "zod";
import type { WorkerBindings } from "../../config/index.ts";
import { correlatedFetch, type Fetch } from "../../observability/index.ts";
import type { BuildBaseServer } from "./http.ts";
import { serviceCallRefused, type ServiceSession } from "./service-session.ts";
import { buildBaseOf } from "./worker.ts";

const CHECK = "collections";
const STATUS_UNAUTHORIZED = 401;
const STATUS_FORBIDDEN = 403;
const STATUS_NOT_FOUND = 404;

/** Where the cached Collections live in the `CACHE` namespace. */
export const COLLECTIONS_CACHE_PREFIX = "buildbase-collections:";

/** One live record of a Collection: its BuildBase record id and its fields. */
export interface CollectionItem {
  readonly id: string;
  readonly data: Readonly<Record<string, unknown>>;
}

export interface CollectionsReader {
  /** The live records of the collection `slug` at its latest version, in BuildBase's order. */
  records(slug: string): Promise<readonly CollectionItem[]>;
}

/** The store the cache writes to: the Worker's KV namespace, or none. */
export type CollectionsCache = Pick<KVNamespace, "get" | "put" | "delete"> | null;

export interface CollectionsOptions {
  readonly server: Pick<BuildBaseServer, "serverUrl" | "orgId">;
  readonly session: ServiceSession;
  readonly fetch: Fetch;
  readonly cache: CollectionsCache;
  /** Freshness of a cached read when BuildBase names no max-age. */
  readonly freshSeconds: number;
}

const recordSchema = z.object({
  _id: z.string().min(1),
  recordId: z.string().min(1).optional(),
  data: z.record(z.string(), z.unknown()),
});

function unavailable(status?: number, cause?: unknown): AppError {
  return new AppError(CORE_ERRORS.unavailable, {
    details: { service: "buildbase", check: CHECK, ...(status === undefined ? {} : { status }) },
    ...(cause === undefined ? {} : { cause }),
  });
}

function failure(error: unknown): AppError | null {
  if (!(error instanceof BuildBaseContentError)) return unavailable(undefined, error);
  if (error.status === STATUS_NOT_FOUND) return null;
  if (error.status === STATUS_UNAUTHORIZED || error.status === STATUS_FORBIDDEN)
    return serviceCallRefused(CHECK, error.status);
  return unavailable(error.status, error);
}

export function createCollectionsReader(options: CollectionsOptions): CollectionsReader {
  const { server, session, cache, freshSeconds } = options;
  const send = options.fetch;
  const client = createServerClient({
    serverUrl: server.serverUrl.replace(/\/+$/, ""),
    apiToken: session.apiToken,
    fetch: (input, init) => send(input, init),
    cache:
      cache === null
        ? false
        : kvCache(cache, { prefix: `${COLLECTIONS_CACHE_PREFIX}${server.orgId}:` }),
    defaultTtlSeconds: freshSeconds,
  });

  return Object.freeze({
    async records(slug) {
      let records: unknown[];
      try {
        records = await client.collections.data(slug);
      } catch (error) {
        const refused = failure(error);
        if (refused === null) return [];
        throw refused;
      }
      return records.flatMap((record) => {
        const parsed = recordSchema.safeParse(record);
        if (!parsed.success) return [];
        return [{ id: parsed.data.recordId ?? parsed.data._id, data: parsed.data.data }];
      });
    },
  } satisfies CollectionsReader);
}

/** The organisation's Collections on the running Worker, cached in its `CACHE` namespace. */
export async function collectionsOf(
  env: WorkerBindings,
  logger: Logger,
  options: { readonly freshSeconds: number; readonly fetch?: Fetch },
): Promise<CollectionsReader> {
  const send = options.fetch ?? correlatedFetch(logger.correlationId);
  const facade = buildBaseOf(env, logger, send);
  const server = await facade.server();
  return createCollectionsReader({
    server,
    session: await facade.serviceSession(),
    fetch: send,
    cache: env.CACHE,
    freshSeconds: options.freshSeconds,
  });
}
