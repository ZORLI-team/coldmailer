// CR-117: under load KV refuses deletes (429 Too Many Requests). Setup's
// reads that must come from D1 (GET /v1/deployment, the setup code, the first
// admin) never delete from KV, so a refusing KV cannot fail them.
import { newId } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { useSetupHarness } from "./fixtures/setup.ts";
import { setupOf } from "./worker.ts";

const harness = useSetupHarness();
const RETURN_URL = "https://api.example.com/";

/** The test KV, except that every delete is refused as KV refuses one under load. */
function refusingDeletes(kv: KVNamespace, deletes: string[]): KVNamespace {
  return new Proxy(kv, {
    get(target, property, receiver) {
      if (property === "delete")
        return (key: string) => {
          deletes.push(key);
          return Promise.reject(new Error("KV DELETE failed: 429 Too Many Requests"));
        };
      const value: unknown = Reflect.get(target, property, receiver);
      return typeof value === "function"
        ? (value as (...args: unknown[]) => unknown).bind(target)
        : value;
    },
  });
}

function setupWith(cache: KVNamespace) {
  return setupOf(
    { ...harness.workerEnv, CACHE: cache },
    createLogger({ correlationId: newId("cor"), sink: () => undefined }),
  );
}

describe("setup when KV refuses deletes (CR-117)", () => {
  it("AC-F009-3 reads from D1 without deleting from KV, so a 429 never fails them", async () => {
    const deletes: string[] = [];
    const setup = setupWith(refusingDeletes(env.CACHE, deletes));
    // The reads that used to clear the cache first.
    expect((await setup.store.readFresh()).state.buildbase).toBeNull();
    expect((await setup.checkToken(harness.setupToken)).state.instanceAdmins).toEqual([]);
    expect(deletes).toEqual([]);

    // A change still tries to clear its key; the refusal is left to the change handler.
    await setup.saveBuildBase(harness.credentials(), { via: "token" }, RETURN_URL);
    expect(await setup.claimFirstAdmin("usr_first", newId("cor"), harness.setupToken)).toBe(true);
    const fresh = await setup.store.readFresh();
    expect(fresh.state.instanceAdmins).toEqual(["usr_first"]);
    expect(fresh.state.buildbase?.clientId).toBe(harness.fake.config.clientId);
    // The fresh read wrote the current state back, so the cached read is current too.
    expect((await setup.store.read()).state.instanceAdmins).toEqual(["usr_first"]);
  });
});
