// CR-123 PERF-5: fewer KV reads and BuildBase calls per request. The setup
// state is kept in the isolate for SETUP_STATE_CACHE_SECONDS; requests that
// find a session's check expired share one BuildBase read; the caller is
// worked out once per request.
import { SETUP_STATE_CACHE_SECONDS } from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import type { Context } from "hono";
import { describe, expect, it } from "vitest";
import { callerOf, setCallerResolver } from "../../http/routes/events/caller.ts";
import type { AppEnv } from "../../http/types.ts";
import type { BuildBaseHttp } from "../buildbase/http.ts";
import type { SessionCache } from "../buildbase/session-cache.ts";
import { createSessions } from "../buildbase/sessions.ts";
import type { SettingsCache, StoredLayer } from "../settings/index.ts";
import { isolateSetupCache } from "./isolate-cache.ts";

const LAYER: StoredLayer = { value: { completedAt: 1 }, version: 1, updatedAt: 1, updatedBy: null };

function countingCache() {
  const reads: string[] = [];
  const cache: SettingsCache = {
    read: (_account, section) => {
      reads.push(section);
      return Promise.resolve(LAYER);
    },
    write: () => Promise.resolve(),
    clear: () => Promise.resolve(),
  };
  return { reads, cache };
}

describe("the setup state in the isolate", () => {
  it("CR-123 PERF-5 is read from KV once per SETUP_STATE_CACHE_SECONDS, however many requests ask", async () => {
    let now = 1_000;
    const { reads, cache } = countingCache();
    const namespace = {};
    const first = isolateSetupCache(cache, namespace, () => now);
    const second = isolateSetupCache(cache, namespace, () => now);
    expect(await first.read("instance", "setup")).toEqual(LAYER);
    expect(await second.read("instance", "setup")).toEqual(LAYER);
    expect(reads).toEqual(["setup"]);
    now += SETUP_STATE_CACHE_SECONDS * 1000;
    await second.read("instance", "setup");
    expect(reads).toEqual(["setup", "setup"]);
  });

  it("CR-123 PERF-5 a change made in this isolate is seen at once", async () => {
    const { reads, cache } = countingCache();
    const isolate = isolateSetupCache(cache, {}, () => 1_000);
    await isolate.read("instance", "setup");
    const changed = { ...LAYER, version: 2 };
    await isolate.write("instance", "setup", changed);
    expect(await isolate.read("instance", "setup")).toEqual(changed);
    await isolate.clear("instance", "setup");
    expect(await isolate.read("instance", "setup")).toEqual(LAYER);
    expect(reads).toEqual(["setup", "setup"]);
  });
});

describe("refreshing a session", () => {
  it("CR-123 PERF-5 requests that arrive together share one BuildBase read", async () => {
    let asked = 0;
    const http = {
      profile: async () => {
        asked += 1;
        await Promise.resolve();
        return { _id: "usr_1", email: "fran@example.test" };
      },
    } as unknown as BuildBaseHttp;
    const cache: SessionCache = {
      read: () => Promise.resolve(null),
      write: () => Promise.resolve(),
      clear: () => Promise.resolve(),
      readAccess: () => Promise.resolve(null),
      writeAccess: () => Promise.resolve(),
      isFresh: () => false,
    };
    const sessions = createSessions({ http, cache, now: () => 1_000 });
    const sessionId = `ses_${newId("cor")}`;
    const answers = await Promise.all([1, 2, 3].map(() => sessions.validate(sessionId)));
    expect(answers.map((answer) => answer.user.id)).toEqual(["usr_1", "usr_1", "usr_1"]);
    expect(asked).toBe(1);
  });
});

describe("the caller of a request", () => {
  it("CR-123 PERF-5 is worked out once, however often guards and handlers ask", async () => {
    let resolved = 0;
    const previous = setCallerResolver(() => {
      resolved += 1;
      return Promise.resolve({ workspaceId: newId("ws"), userId: "usr_1" });
    });
    try {
      const c = { req: { raw: new Request("https://api.example.test/v1/offers") } };
      const context = c as unknown as Context<AppEnv>;
      const [one, two] = await Promise.all([callerOf(context), callerOf(context)]);
      expect(one).toBe(two);
      expect(resolved).toBe(1);
    } finally {
      setCallerResolver(previous);
    }
  });
});
