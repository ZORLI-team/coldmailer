// @ts-check
// T-066: self-host deployment (F-051). scripts/setup-cloudflare.mjs runs
// against a fake Cloudflare account here: nothing reaches Cloudflare, no
// command runs and no file is written.
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { readJson } from "../src/workspace.js";
import { ACCOUNT, fakeCloudflare, TOKEN } from "./fake-cloudflare.js";
import { repoRoot } from "./helpers.js";

// The script lives at the repository root, outside every package, so it is
// loaded by its path; the casts keep its types.
/** @type {typeof import("../../../scripts/setup-cloudflare/config.mjs")} */
const config = await import(
  pathToFileURL(join(repoRoot, "scripts/setup-cloudflare/config.mjs")).href
);
/** @type {typeof import("../../../scripts/setup-cloudflare/run.mjs")} */
const script = await import(pathToFileURL(join(repoRoot, "scripts/setup-cloudflare/run.mjs")).href);
const { readWranglerConfig, renamed, SELF_HOST_CONFIG } = config;
const { DEPLOY_STEPS, setupCloudflare } = script;

/**
 * Runs the script with fakes; collects its output, files and commands.
 * @param {string[]} argv
 * @param {ReturnType<typeof fakeCloudflare>} cloudflare
 * @param {{ env?: Record<string, string>, status?: number, root?: string }} [options]
 */
async function runScript(
  argv,
  cloudflare,
  { env = { CLOUDFLARE_API_TOKEN: TOKEN }, status = 0, root = repoRoot } = {},
) {
  /** @type {string[]} */
  const lines = [];
  /** @type {Map<string, string>} */
  const files = new Map();
  /** @type {{ command: string, args: string[], env: Record<string, string | undefined> }[]} */
  const commands = [];
  const code = await setupCloudflare({
    argv,
    env,
    root,
    fetch: cloudflare.fetch,
    run: (command, args, childEnv) => {
      commands.push({ command, args, env: childEnv });
      cloudflare.state.deployed = true;
      return status;
    },
    write: (path, text) => files.set(path, text),
    say: (line) => lines.push(line),
  });
  return { code, output: lines.join("\n"), files, commands };
}

/** @param {string} text */
const parseJsonc = (text) =>
  JSON.parse(
    text
      .split("\n")
      .filter((line) => !line.trimStart().startsWith("//"))
      .join("\n"),
  );

const API_OUT = join(repoRoot, "apps/api", SELF_HOST_CONFIG);
const APP_OUT = join(repoRoot, "apps/app", SELF_HOST_CONFIG);

describe("scripts/setup-cloudflare.mjs", () => {
  it("AC-F051-1 creates D1, R2, KV, every queue, Vectorize and AI Gateway on an empty account and prints what it did", async () => {
    const cloudflare = fakeCloudflare();
    const { code, output, files } = await runScript([], cloudflare);
    expect(code).toBe(0);
    const posted = cloudflare.calls
      .filter((c) => c.method === "POST")
      .map((c) => c.path.split("/").slice(3).join("/"));
    expect(posted.filter((p) => p === "d1/database")).toHaveLength(1);
    expect(posted.filter((p) => p === "r2/buckets")).toHaveLength(1);
    expect(posted.filter((p) => p === "storage/kv/namespaces")).toHaveLength(1);
    expect(posted.filter((p) => p === "queues")).toHaveLength(8);
    expect(posted.filter((p) => p === "vectorize/v2/indexes")).toHaveLength(1);
    expect(posted.filter((p) => p === "ai-gateway/gateways")).toHaveLength(1);
    expect(cloudflare.state.queues.map((q) => q.queue_name)).toContain("zorli-dead-letters");
    expect(cloudflare.state.vectorize[0].config).toEqual({ dimensions: 768, metric: "cosine" });
    for (const label of [
      "D1 database",
      "R2 bucket",
      "KV namespace",
      "Queue",
      "Vectorize index",
      "AI Gateway",
    ]) {
      expect(output).toMatch(new RegExp(`created\\s+${label}`));
    }
    expect(output).toContain("Durable Object MailboxCoordinator");
    expect(output).toContain("Workflow zorli-sequence");
    expect(output).toContain("Created 13 resource(s)");
    expect(output).toContain("https://zorli-app.example.workers.dev");
    expect(output).toContain(`account id ${ACCOUNT}, gateway id zorli`);
    expect(output).not.toContain(TOKEN);
    expect([...files.keys()].sort()).toEqual([API_OUT, APP_OUT].sort());
  });

  it("AC-F051-1 writes a configuration with every staging binding, the account's ids and no staging name or id", async () => {
    const cloudflare = fakeCloudflare();
    const { files } = await runScript(["--prefix", "acme-mail"], cloudflare);
    const text = files.get(API_OUT) ?? "";
    const config = parseJsonc(text);
    const staging = readWranglerConfig(join(repoRoot, "apps/api/wrangler.jsonc"))["env"]["staging"];
    for (const key of Object.keys(staging)) expect(config).toHaveProperty(key);
    expect(config.name).toBe("acme-mail-api");
    expect(config.env).toBeUndefined();
    expect(config.d1_databases[0].database_id).toBe(cloudflare.state.d1[0].uuid);
    expect(config.kv_namespaces[0].id).toBe(cloudflare.state.kv[0].id);
    expect(config.vectorize).toEqual([{ binding: "VECTORIZE", index_name: "acme-mail-memory" }]);
    expect(config.queues.consumers[0].dead_letter_queue).toBe("acme-mail-dead-letters");
    expect(config.analytics_engine_datasets[0].dataset).toBe("acme_mail_metrics");
    expect(text).not.toContain("zorli-staging");
    expect(text).not.toContain(staging.d1_databases[0].database_id);
    expect(text).not.toContain(staging.kv_namespaces[0].id);
    expect(text).not.toMatch(/MASTER_KEY"\s*:/);
    expect(parseJsonc(files.get(APP_OUT) ?? "").name).toBe("acme-mail-app");
  });

  it("AC-F051-1 CR-117 gives each prefix its own rate limiter namespace, the same on every run", async () => {
    const limiters = async (/** @type {string} */ prefix) => {
      const { files } = await runScript(["--prefix", prefix], fakeCloudflare());
      return parseJsonc(files.get(API_OUT) ?? "").ratelimits;
    };
    const staging = readWranglerConfig(join(repoRoot, "apps/api/wrangler.jsonc"));
    const stagingIds = new Set([
      ...staging["ratelimits"].map(
        (/** @type {{ name: string, namespace_id: string }} */ l) => l.namespace_id,
      ),
      ...staging["env"]["staging"]["ratelimits"].map(
        (/** @type {{ name: string, namespace_id: string }} */ l) => l.namespace_id,
      ),
    ]);
    const acme = await limiters("acme-mail");
    expect(acme.map((/** @type {{ name: string, namespace_id: string }} */ l) => l.name)).toEqual(
      staging["ratelimits"].map(
        (/** @type {{ name: string, namespace_id: string }} */ l) => l.name,
      ),
    );
    // Everything but the id is staging's (the limit and period stay checked by src/mcp/wrangler.test.ts).
    expect(acme[0].simple).toEqual(staging["ratelimits"][0].simple);
    expect(await limiters("acme-mail")).toEqual(acme);
    const ids = new Set();
    for (const prefix of ["acme-mail", "zorli", "zorli-flowtest", "beta", "acme-mail2"]) {
      for (const limiter of await limiters(prefix)) {
        const id = limiter.namespace_id;
        expect(id, prefix).toMatch(/^[1-9][0-9]{5}$/);
        expect(stagingIds.has(id), prefix).toBe(false);
        ids.add(id);
      }
    }
    expect(ids.size).toBe(5 * staging["ratelimits"].length);
    expect(config.rateLimitNamespaceId("acme-mail", "MCP_RATE_LIMITER")).toBe(acme[0].namespace_id);
  });

  it("AC-F051-1 the printed deploy command repeats the run's prefix and account", async () => {
    const custom = await runScript(
      ["--prefix", "acme-mail", "--account-id", ACCOUNT],
      fakeCloudflare(),
    );
    expect(custom.output).toContain(
      `node scripts/setup-cloudflare.mjs --prefix acme-mail --account-id ${ACCOUNT} --deploy`,
    );
    const plain = await runScript([], fakeCloudflare());
    expect(plain.output).toContain("`node scripts/setup-cloudflare.mjs --deploy`");
  });

  it("CR-152 a run without --prefix keeps the prefix the instance was set up with", async () => {
    const root = mkdtempSync(join(tmpdir(), "ce-setup-"));
    try {
      for (const dir of ["apps/api", "apps/app"]) {
        mkdirSync(join(root, dir), { recursive: true });
        copyFileSync(join(repoRoot, dir, "wrangler.jsonc"), join(root, dir, "wrangler.jsonc"));
      }
      const file = join(root, "apps/api", SELF_HOST_CONFIG);
      const old = await runScript(["--prefix", "coldmailer"], fakeCloudflare(), { root });
      writeFileSync(file, old.files.get(file) ?? "");
      const upgraded = await runScript([], fakeCloudflare(), { root });
      expect(upgraded.output).toContain('prefix "coldmailer"');
      expect(upgraded.files.get(file)).toContain('"name": "coldmailer-api"');
      const chosen = await runScript(["--prefix", "acme"], fakeCloudflare(), { root });
      expect(chosen.output).toContain('prefix "acme"');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("AC-F051-1 a second run finds everything and creates nothing", async () => {
    const cloudflare = fakeCloudflare();
    await runScript([], cloudflare);
    const before = cloudflare.calls.filter((c) => c.method === "POST").length;
    const again = await runScript([], cloudflare);
    expect(again.code).toBe(0);
    expect(cloudflare.calls.filter((c) => c.method === "POST")).toHaveLength(before);
    expect(again.output).toContain("Created 0 resource(s)");
    expect(again.output).not.toMatch(/^\s+created/m);
  });

  it("AC-F051-1 --dry-run only reads and writes nothing", async () => {
    const cloudflare = fakeCloudflare();
    const { code, output, files, commands } = await runScript(["--dry-run"], cloudflare);
    expect(code).toBe(0);
    expect(cloudflare.calls.every((c) => c.method === "GET")).toBe(true);
    expect(files.size).toBe(0);
    expect(commands).toHaveLength(0);
    expect(output).toMatch(/would create\s+D1 database\s+zorli/);
  });

  it("AC-F051-1 AC-F051-2 --deploy migrates and deploys the API before the app, then lists what the deploy created", async () => {
    const cloudflare = fakeCloudflare();
    const { code, output, commands } = await runScript(["--deploy"], cloudflare);
    expect(code).toBe(0);
    expect(commands.map((c) => [c.command, ...c.args].join(" "))).toEqual(
      DEPLOY_STEPS.map(([c, a]) => [c, ...a].join(" ")),
    );
    expect(commands[0]?.env["CLOUDFLARE_ACCOUNT_ID"]).toBe(ACCOUNT);
    expect(output).toContain(
      "Durable Object namespaces: MailboxCoordinator, WorkspaceLive, PersonaBuilder",
    );
    expect(output).toContain("Workflows: zorli-sequence");
    expect(output).toContain("MASTER_KEY is not set yet");
  });

  it("AC-F051-2 a failed deploy step stops the rest", async () => {
    const { code, output, commands } = await runScript(["--deploy"], fakeCloudflare(), {
      status: 1,
    });
    expect(code).toBe(1);
    expect(commands).toHaveLength(1);
    expect(output).toContain("nothing after it ran");
  });

  it("AC-F051-2 the self-host deploy applies pending D1 migrations before it deploys", () => {
    /** @param {string} dir */
    const script = (dir) =>
      /** @type {{ scripts: Record<string, string> }} */ (
        readJson(join(repoRoot, dir, "package.json"))
      ).scripts["deploy:self-host"] ?? "";
    const api = script("apps/api");
    expect(api).toMatch(
      /^wrangler d1 migrations apply DB --remote --config wrangler\.self-host\.jsonc && wrangler deploy --config wrangler\.self-host\.jsonc$/,
    );
    expect(script("apps/app")).toBe("wrangler deploy --config wrangler.self-host.jsonc");
  });

  it("refuses a bad prefix, a missing token, and asks for an account when the token sees several", async () => {
    expect((await runScript(["--prefix", "Bad_Name"], fakeCloudflare())).code).toBe(2);
    const noToken = await runScript([], fakeCloudflare(), { env: {} });
    expect(noToken.code).toBe(2);
    expect(noToken.output).toContain("CLOUDFLARE_API_TOKEN");
    await expect(runScript([], fakeCloudflare({ accounts: 2 }))).rejects.toThrow(
      /pass --account-id/,
    );
    const picked = await runScript(["--account-id", ACCOUNT], fakeCloudflare({ accounts: 2 }));
    expect(picked.code).toBe(0);
  });

  it("names Cloudflare's error, never the token", async () => {
    const error = await runScript([], fakeCloudflare(), {
      env: { CLOUDFLARE_API_TOKEN: "wrong-token" },
    }).catch((/** @type {Error} */ e) => e);
    expect(error).toBeInstanceOf(Error);
    expect(String(error)).toContain("Authentication error (code 10000)");
    expect(String(error)).not.toContain("wrong-token");
  });

  it("renames only staging names", () => {
    expect(renamed("zorli-staging-mail", "acme")).toBe("acme-mail");
    expect(renamed("zorli_staging_metrics", "acme-mail")).toBe("acme_mail_metrics");
    expect(() => renamed("other-queue", "acme")).toThrow(/does not start with/);
  });
});

describe("docs/self-hosting", () => {
  /** @param {string} rel */
  const doc = (rel) => readFileSync(join(repoRoot, "docs/self-hosting", rel), "utf8");

  it("AC-F051-3 covers BuildBase and Google apps, domains, tracking domains and upgrades", () => {
    expect(doc("README.md")).toContain("node scripts/setup-cloudflare.mjs");
    expect(doc("buildbase.md")).toMatch(/webhook/i);
    expect(doc("google.md")).toContain("https://www.googleapis.com/auth/gmail.readonly");
    expect(doc("domains.md")).toMatch(/custom domain/i);
    expect(doc("tracking-domains.md")).toMatch(/Cloudflare for SaaS/);
    expect(doc("upgrades.md")).toContain("deploy:self-host");
  });
});
