// T-046: the BuildBase facade's Collections client (AC-F035-1): the SDK's
// server client with the org API token, cached in the Worker's KV namespace,
// against the fake BuildBase and hand-made answers. No real host is reached.
import { AppError } from "@ce/core/errors";
import { createFakeBuildBase } from "@ce/testing/buildbase";
import { FakeClock } from "@ce/testing/clock";
import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it } from "vitest";
import {
  createCollectionsReader,
  forgetServiceSessions,
  type ServiceSession,
} from "../../platform/buildbase/index.ts";
import { clearCollectionsCache } from "./fixtures/library.ts";

const SLUG = "persona-templates";
const FRESH_SECONDS = 300;

afterEach(async () => {
  await clearCollectionsCache();
  forgetServiceSessions();
});

function organisation(orgId?: string) {
  const fake = createFakeBuildBase({
    clock: new FakeClock(),
    baseUrl: "https://buildbase.test",
    ...(orgId === undefined ? {} : { orgId }),
  });
  const session: ServiceSession = {
    kind: "service",
    apiToken: fake.config.apiToken,
    sessionId: fake.serviceSession(),
    expiresAt: Number.MAX_SAFE_INTEGER,
  };
  const server = { serverUrl: `${fake.baseUrl}/`, orgId: fake.config.orgId };
  let down = false;
  const send = (input: RequestInfo | URL, init?: RequestInit) =>
    down ? Promise.reject(new TypeError("BuildBase is not answering")) : fake.fetch(input, init);
  const reader = (freshSeconds = FRESH_SECONDS) =>
    createCollectionsReader({ server, session, fetch: send, cache: env.CACHE, freshSeconds });
  return {
    fake,
    reader,
    goDown: () => {
      down = true;
    },
    reads: () => fake.requestsTo(`/api/collections/data/${SLUG}`),
  };
}

const answering = (status: number, body: unknown) => () =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

function readerAnswering(status: number, body: unknown, cache: typeof env.CACHE | null = null) {
  return createCollectionsReader({
    server: { serverUrl: "https://buildbase.test", orgId: "0123456789abcdef01234567" },
    session: {
      kind: "service",
      apiToken: "0123456789abcdef01234567:svc",
      sessionId: "service-session",
      expiresAt: 0,
    },
    fetch: answering(status, body),
    cache,
    freshSeconds: FRESH_SECONDS,
  });
}

async function failure(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    if (error instanceof AppError) return { code: error.code, details: error.details };
    throw error;
  }
  throw new Error("expected a failure");
}

describe("BuildBase Collections", () => {
  it("AC-F035-1 reads a collection's live records with the org API token, by record id", async () => {
    const { fake, reader, reads } = organisation();
    const [first, second] = fake.setCollection(SLUG, [{ name: "One" }, { name: "Two" }]);
    expect(await reader().records(SLUG)).toEqual([
      { id: first?.recordId, data: { name: "One" } },
      { id: second?.recordId, data: { name: "Two" } },
    ]);
    const [request] = reads();
    expect(request).toMatchObject({ method: "GET", orgToken: true });
    expect(request?.sessionId).toBeUndefined();
  });

  it("AC-F035-1 caches each read in KV, shared by every reader of the organisation", async () => {
    const { fake, reader, reads } = organisation();
    fake.setCollection(SLUG, [{ name: "One" }]);
    await reader().records(SLUG);
    await reader().records(SLUG);
    expect(reads()).toHaveLength(1);
    const keys = await env.CACHE.list({ prefix: `buildbase-collections:${fake.config.orgId}:` });
    expect(keys.keys.length).toBeGreaterThan(0);
    // Another organisation never reads this one's copy.
    const other = organisation("fedcba9876543210fedcba98");
    other.fake.setCollection(SLUG, [{ name: "Theirs" }]);
    expect((await other.reader().records(SLUG)).map((record) => record.data)).toEqual([
      { name: "Theirs" },
    ]);
  });

  it("AC-F035-1 serves the last good copy while BuildBase is unreachable", async () => {
    const { fake, reader, reads, goDown } = organisation();
    fake.setCollection(SLUG, [{ name: "One" }]);
    // Fresh for no time at all, so the next read asks BuildBase again.
    expect(await reader(0).records(SLUG)).toHaveLength(1);
    goDown();
    expect((await reader(0).records(SLUG)).map((record) => record.data)).toEqual([{ name: "One" }]);
    expect(reads()).toHaveLength(1);
  });

  it("AC-F035-1 a collection BuildBase does not have is empty", async () => {
    const { reader } = organisation();
    expect(await reader().records("no-such-collection")).toEqual([]);
  });

  it("AC-F035-1 a refused token is buildbase.api_token_refused; no answer is dependency.unavailable", async () => {
    for (const status of [401, 403])
      expect(await failure(readerAnswering(status, { message: "no" }).records(SLUG))).toEqual({
        code: "buildbase.api_token_refused",
        details: { service: "buildbase", check: "collections", status },
      });
    expect(await failure(readerAnswering(502, {}).records(SLUG))).toEqual({
      code: "dependency.unavailable",
      details: { service: "buildbase", check: "collections", status: 502 },
    });
    const { reader, goDown } = organisation();
    goDown();
    expect((await failure(reader().records(SLUG))).code).toBe("dependency.unavailable");
  });

  it("CL-CODE-04 records BuildBase answers are parsed; unreadable ones and archived ones are left out", async () => {
    const records = [
      {
        _id: "a1",
        recordId: "r1",
        collectionId: "c",
        versionId: "v",
        archived: false,
        data: { name: "Kept" },
      },
      {
        _id: "a2",
        collectionId: "c",
        versionId: "v",
        archived: false,
        data: { name: "No record id" },
      },
      { _id: "a3", collectionId: "c", versionId: "v", archived: true, data: { name: "Archived" } },
      { _id: "a4", collectionId: "c", versionId: "v", archived: false, data: "not an object" },
    ];
    expect(await readerAnswering(200, { success: true, data: records }).records(SLUG)).toEqual([
      { id: "r1", data: { name: "Kept" } },
      { id: "a2", data: { name: "No record id" } },
    ]);
  });
});
