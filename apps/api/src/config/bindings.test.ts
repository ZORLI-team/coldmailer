// T-008 step 5: the bindings in wrangler.jsonc (D1, R2, KV, Queues, Analytics
// Engine) exist in workerd under the names of docs/infrastructure.md.
import { env } from "cloudflare:workers";
import { describe, expect, expectTypeOf, it } from "vitest";
import type { WorkerBindings, WorkerEnv, WorkerSecrets, WorkerVariables } from "./env.ts";
import { workerEnv } from "./worker-env.ts";

const QUEUES = [
  "QUEUE_MAIL",
  "QUEUE_AI",
  "QUEUE_SEND",
  "QUEUE_RESEARCH",
  "QUEUE_TRACKING",
  "QUEUE_DELIVERY",
  "QUEUE_SYSTEM",
] as const satisfies readonly (keyof WorkerBindings)[];

describe("Worker bindings", () => {
  it("binds the D1 database as DB", async () => {
    const row = await env.DB.prepare("select 1 as one").first<{ one: number }>();
    expect(row?.one).toBe(1);
  });

  it("binds the R2 bucket as BLOBS", async () => {
    await env.BLOBS.put("raw/ws_test/msg_test.eml", "fake");
    expect(await (await env.BLOBS.get("raw/ws_test/msg_test.eml"))?.text()).toBe("fake");
  });

  it("binds the KV namespace as CACHE", async () => {
    await env.CACHE.put("probe", "1");
    expect(await env.CACHE.get("probe")).toBe("1");
  });

  it("binds a producer for each of the seven F-005 topic queues", async () => {
    const sent: string[] = [];
    for (const name of QUEUES) {
      await env[name].send({ probe: name });
      sent.push(name);
    }
    expect(sent).toEqual([...QUEUES]);
  });

  it("binds the Analytics Engine dataset as METRICS", () => {
    expect(typeof env.METRICS.writeDataPoint).toBe("function");
  });

  it("satisfies the WorkerBindings type the HTTP layer uses", () => {
    const bindings: WorkerBindings = env;
    expect(Object.keys(bindings)).toEqual(
      expect.arrayContaining(["DB", "BLOBS", "CACHE", ...QUEUES]),
    );
  });

  it("CR-156 `workerEnv` answers every binding, variable and secret `WorkerEnv` names", async () => {
    const deployed: WorkerEnv = await workerEnv();
    expect(deployed.DB).toBe(env.DB);
    expectTypeOf<keyof WorkerVariables | keyof WorkerSecrets>().toExtend<keyof Cloudflare.Env>();
  });
});
