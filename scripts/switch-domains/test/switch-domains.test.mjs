// @ts-check
// T-075: official domains cutover (F-051). scripts/switch-domains.mjs runs
// against a fake Cloudflare account in the shape of T-066's
// (packages/config/test/fake-cloudflare.js, which a script may not import
// across the package boundary): one account, a zone, the two Workers, custom
// domains and the new hosts' answers. Nothing reaches Cloudflare or the
// network.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { consoleSteps, hostProblem, siblingApiHost, switchDomains } from "../../switch-domains.mjs";

const ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const ACCOUNT = "0123456789abcdef0123456789abcdef";
const TOKEN = "fake-token-for-tests";
const ZONE = "zone0000000000000000000000000001";
const APP = "https://app.example.com";
const API = "https://api.example.com";

/** @param {unknown} result */
const ok = (result) => new Response(JSON.stringify({ success: true, errors: [], result }));

/**
 * The fake account plus a zone `example.com`, the two Workers and the new
 * hosts, which answer once their custom domain is attached.
 * @param {{ vars?: Record<string, string>, records?: string[], domains?: { hostname: string, service: string }[], cors?: boolean }} [options]
 */
function fakeAccount({ vars = {}, records = [], domains = [], cors = true } = {}) {
  const attached = [...domains];
  /** @type {{ method: string, url: string, body: any }[]} */
  const calls = [];
  const base = "https://api.cloudflare.com/client/v4";
  const account = `/accounts/${ACCOUNT}`;
  /** @param {string} input @param {RequestInit} [init] */
  const fetch = async (input, init) => {
    const url = new URL(input);
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    calls.push({ method, url: input, body });
    const live = attached.some((d) => d.hostname === url.hostname);
    if (url.hostname === "api.example.com" || url.hostname === "app.example.com") {
      if (!live) throw new TypeError("fetch failed");
      if (method === "OPTIONS")
        return new Response(null, {
          status: 204,
          headers: cors ? { "access-control-allow-origin": APP } : {},
        });
      if (url.pathname === "/health") return new Response("{}");
      if (url.pathname === "/config.json") return new Response(JSON.stringify({ apiBaseUrl: API }));
    }
    const path = url.pathname.replace("/client/v4", "");
    if (new Headers(init?.headers).get("authorization") !== `Bearer ${TOKEN}`)
      return new Response(
        JSON.stringify({
          success: false,
          errors: [{ code: 10000, message: "Authentication error" }],
        }),
        { status: 403 },
      );
    if (input.startsWith(base) && path === "/zones")
      return ok(
        url.searchParams.get("name") === "example.com" ? [{ id: ZONE, name: "example.com" }] : [],
      );
    if (path.startsWith(`${account}/workers/scripts/zorli-`) && path.endsWith("/settings")) {
      const worker = path.split("/")[5];
      const bindings = Object.entries(vars)
        .filter(([key]) => key.startsWith(`${worker}:`))
        .map(([key, text]) => ({ type: "plain_text", name: key.split(":")[1], text }));
      return ok({ bindings: [...bindings, { type: "secret_text", name: "MASTER_KEY" }] });
    }
    if (path === `${account}/workers/domains` && method === "PUT") {
      attached.push({ hostname: body.hostname, service: body.service });
      return ok({ id: "d1", ...body });
    }
    if (path === `${account}/workers/domains`) return ok(attached);
    if (path === `/zones/${ZONE}/dns_records`)
      return ok(
        records
          .filter((name) => name === url.searchParams.get("name"))
          .map((name) => ({ type: "CNAME", name })),
      );
    if (path === "/accounts") return ok([{ id: ACCOUNT, name: "Account" }]);
    return new Response(
      JSON.stringify({ success: false, errors: [{ code: 7003, message: "No route" }] }),
      { status: 404 },
    );
  };
  return { fetch, calls, attached };
}

/** @param {string[]} argv @param {ReturnType<typeof fakeAccount>} account @param {Record<string, string>} [env] */
async function run(argv, account, env = { CLOUDFLARE_API_TOKEN: TOKEN }) {
  /** @type {string[]} */
  const lines = [];
  const code = await switchDomains({
    argv,
    env,
    fetch: account.fetch,
    say: (line) => lines.push(line),
  });
  return { code, output: lines.join("\n") };
}

const HOSTS = ["--app-host", "app.example.com", "--api-host", "api.example.com"];
const writes = (/** @type {ReturnType<typeof fakeAccount>} */ a) =>
  a.calls.filter((c) => c.method !== "GET" && c.method !== "OPTIONS");

describe("scripts/switch-domains.mjs", () => {
  it("AC-F051-3 attaches both custom domains, checks the new hosts and lists the console steps", async () => {
    const account = fakeAccount();
    const { code, output } = await run(HOSTS, account);
    assert.equal(code, 0, output);
    assert.deepEqual(
      writes(account).map((c) => [c.method, c.body.hostname, c.body.service, c.body.zone_id]),
      [
        ["PUT", "app.example.com", "zorli-app", ZONE],
        ["PUT", "api.example.com", "zorli-api", ZONE],
      ],
    );
    assert.equal((output.match(/^ {2}pass/gm) ?? []).length, 4);
    for (const line of consoleSteps(APP, API)) assert.ok(output.includes(line));
    assert.ok(output.includes(`${API}/v1/mailboxes/oauth/callback`));
    assert.ok(output.includes(`${APP}/sign-in`));
    assert.ok(!output.includes(TOKEN));
  });

  it("AC-F051-3 --dry-run only reads and attaches nothing", async () => {
    const account = fakeAccount();
    const { code, output } = await run([...HOSTS, "--dry-run"], account);
    assert.equal(code, 0, output);
    assert.deepEqual(writes(account), []);
    assert.match(output, /would attach +app\.example\.com -> zorli-app/);
    assert.match(output, /would attach +api\.example\.com -> zorli-api/);
    assert.ok(!account.calls.some((c) => [API, APP].includes(new URL(c.url).origin)));
  });

  it("AC-F051-3 a second run finds both domains attached and changes nothing", async () => {
    const account = fakeAccount();
    await run(HOSTS, account);
    const before = writes(account).length;
    const { code, output } = await run(HOSTS, account);
    assert.equal(code, 0, output);
    assert.equal(writes(account).length, before);
    assert.match(output, /attached +app\.example\.com -> zorli-app/);
  });

  it("AC-F051-3 names Worker variables that still pin the old hosts and fails until they change", async () => {
    const old = "https://zorli-api.example.workers.dev";
    const account = fakeAccount({
      vars: {
        "zorli-app:API_BASE_URL": old,
        "zorli-api:APP_ORIGINS": "https://zorli-app.example.workers.dev",
      },
    });
    const { code, output } = await run(HOSTS, account);
    assert.equal(code, 1);
    assert.ok(
      output.includes(`App Worker variable API_BASE_URL names ${old}: change it to ${API}`),
    );
    assert.ok(output.includes(`APP_ORIGINS leaves out ${APP}`));
  });

  it("AC-F051-3 reports when the API refuses the new app origin", async () => {
    const account = fakeAccount({ cors: false });
    const { code, output } = await run(HOSTS, account);
    assert.equal(code, 1);
    assert.match(output, /FAIL {2}the API lets https:\/\/app\.example\.com call it/);
    assert.match(output, /App address, empty the list/);
  });

  it("AC-F051-3 --check only checks, needs no token and asks to wait for a certificate", async () => {
    const account = fakeAccount();
    const { code, output } = await run([...HOSTS, "--check"], account, {});
    assert.equal(code, 1);
    assert.deepEqual(writes(account), []);
    assert.match(output, /a new certificate can take a few minutes/);
  });

  it("AC-F051-3 refuses hosts that are not named alike, a workers.dev host and a missing token", async () => {
    const account = fakeAccount();
    const named = await run(
      ["--app-host", "www.example.com", "--api-host", "api.example.com"],
      account,
    );
    assert.equal(named.code, 2);
    assert.match(named.output, /name the hosts alike/);
    const dev = await run(
      ["--app-host", "app.x.workers.dev", "--api-host", "api.x.workers.dev"],
      account,
    );
    assert.equal(dev.code, 2);
    assert.equal((await run(HOSTS, account, {})).code, 2);
    assert.deepEqual(account.calls, []);
    assert.equal(siblingApiHost("zorli-app.example.com"), "zorli-api.example.com");
    assert.equal(hostProblem("App.example.com/x") !== null, true);
    assert.equal(hostProblem("localhost") !== null, true);
  });

  it("CR-188 takes an app on the bare domain, with its API on the api subdomain", async () => {
    const account = fakeAccount();
    const bare = ["--app-host", "example.com", "--api-host", "api.example.com", "--dry-run"];
    const { code, output } = await run(bare, account);
    assert.equal(code, 0, output);
    assert.match(output, /would attach +example\.com -> zorli-app/);
    const wrong = await run(["--app-host", "example.com", "--api-host", "example.com"], account);
    assert.equal(wrong.code, 2);
  });

  it("CR-188 keeps the old addresses working: both app origins, and workers.dev stays on for the API", () => {
    const steps = consoleSteps(APP, API).join("\n");
    assert.match(steps, /APP_ORIGINS to https:\/\/app\.example\.com and the old app address/);
    assert.match(steps, /Keep workers\.dev on for the API Worker/);
  });

  it("AC-F051-3 stops on a host with a DNS record or another Worker's domain, attaching nothing", async () => {
    const record = fakeAccount({ records: ["api.example.com"] });
    const a = await run(HOSTS, record);
    assert.equal(a.code, 1);
    assert.match(a.output, /api\.example\.com already has a DNS record \(CNAME\)/);
    assert.deepEqual(writes(record), []);
    const taken = fakeAccount({ domains: [{ hostname: "app.example.com", service: "other" }] });
    const b = await run(HOSTS, taken);
    assert.equal(b.code, 1);
    assert.match(b.output, /already a custom domain of the Worker other/);
    assert.deepEqual(writes(taken), []);
  });

  it("AC-F051-3 docs/DOMAINS.md runs the script and lists the BuildBase and Google changes", () => {
    const text = readFileSync(`${ROOT}/docs/DOMAINS.md`, "utf8");
    for (const part of [
      "node scripts/switch-domains.mjs",
      "--dry-run",
      "--check",
      "BuildBase",
      "Google",
      "/v1/mailboxes/oauth/callback",
      "/v1/webhooks/buildbase",
      "/sign-in",
    ])
      assert.ok(text.includes(part), part);
  });
});
