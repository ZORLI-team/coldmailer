// @ts-check
/**
 * A fake Cloudflare API for packages/config/test/setup-cloudflare.test.js
 * (T-066): one account, in memory, answering the calls
 * scripts/setup-cloudflare.mjs makes. Nothing reaches Cloudflare.
 */

export const ACCOUNT = "0123456789abcdef0123456789abcdef";
export const TOKEN = "fake-token-for-tests";

/**
 * A fake Cloudflare API with an account holding `seed` resources.
 * @param {{ accounts?: number, workerDeployed?: boolean }} [options]
 */
export function fakeCloudflare({ accounts = 1, workerDeployed = false } = {}) {
  /** @type {{ method: string, path: string, body: any }[]} */
  const calls = [];
  const state = {
    d1: /** @type {any[]} */ ([]),
    r2: /** @type {any[]} */ ([]),
    kv: /** @type {any[]} */ ([]),
    queues: /** @type {any[]} */ ([]),
    vectorize: /** @type {any[]} */ ([]),
    gateways: /** @type {any[]} */ ([]),
    deployed: workerDeployed,
  };
  let next = 0;
  const newId = () => `id${String((next += 1)).padStart(30, "0")}`;
  /** @param {unknown} result */
  const ok = (result) =>
    new Response(JSON.stringify({ success: true, errors: [], result, result_info: {} }));
  /** @param {string} input @param {RequestInit} [init] */
  const fetch = async (input, init) => {
    const url = new URL(input);
    const path = url.pathname.replace("/client/v4", "");
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    calls.push({ method, path, body });
    if (new Headers(init?.headers).get("authorization") !== `Bearer ${TOKEN}`) {
      return new Response(
        JSON.stringify({
          success: false,
          errors: [{ code: 10000, message: "Authentication error" }],
        }),
        { status: 403 },
      );
    }
    const a = `/accounts/${ACCOUNT}`;
    if (path === "/accounts") {
      return ok(
        Array.from({ length: accounts }, (_, i) => ({
          id: i === 0 ? ACCOUNT : `other${i}`,
          name: `Account ${i}`,
        })),
      );
    }
    if (path === `${a}/d1/database`) {
      if (method === "POST") {
        const db = { uuid: newId(), name: body.name };
        state.d1.push(db);
        return ok(db);
      }
      return ok(state.d1.filter((db) => db.name === url.searchParams.get("name")));
    }
    if (path === `${a}/r2/buckets`) {
      if (method === "POST") {
        state.r2.push({ name: body.name });
        return ok({ name: body.name });
      }
      return ok({ buckets: state.r2 });
    }
    if (path === `${a}/storage/kv/namespaces`) {
      if (method === "POST") {
        const namespace = { id: newId(), title: body.title };
        state.kv.push(namespace);
        return ok(namespace);
      }
      return ok(state.kv);
    }
    if (path === `${a}/queues`) {
      if (method === "POST") {
        const queue = { queue_id: newId(), queue_name: body.queue_name };
        state.queues.push(queue);
        return ok(queue);
      }
      return ok(state.queues);
    }
    if (path === `${a}/vectorize/v2/indexes`) {
      if (method === "POST") {
        state.vectorize.push({ name: body.name, config: body.config });
        return ok({ name: body.name });
      }
      return ok(state.vectorize);
    }
    if (path === `${a}/ai-gateway/gateways`) {
      if (method === "POST") {
        state.gateways.push({ id: body.id });
        return ok({ id: body.id });
      }
      return ok(state.gateways);
    }
    if (path === `${a}/workers/subdomain`) return ok({ subdomain: "example" });
    if (path === `${a}/workers/durable_objects/namespaces`) {
      return ok(
        state.deployed
          ? ["MailboxCoordinator", "WorkspaceLive", "PersonaBuilder"].map((c) => ({
              class: c,
              script: "coldmailer-api",
            }))
          : [],
      );
    }
    if (path === `${a}/workflows`) {
      return ok(
        state.deployed ? [{ name: "coldmailer-sequence", script_name: "coldmailer-api" }] : [],
      );
    }
    if (path === `${a}/workers/scripts/coldmailer-api/secrets`) return ok([]);
    return new Response(
      JSON.stringify({ success: false, errors: [{ code: 7003, message: "No route" }] }),
      { status: 404 },
    );
  };
  return { fetch, calls, state };
}
