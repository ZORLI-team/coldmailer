// @ts-check
// T-072: staging on Cloudflare. The deployed Workers are bound to the
// resources in docs/infrastructure.md, the API's deploy applies pending D1
// migrations before the new version goes live, the App Worker finds the API
// by name, and docs/staging.md names every variable and secret, never values.
// The API deploys its `staging` environment: the top level's bindings plus
// Workers AI, which nothing local may reach (CR-051, CR-062).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readJson } from "../src/workspace.js";
import { repoRoot } from "./helpers.js";

/** @param {string} rel */
const read = (rel) => readFileSync(join(repoRoot, rel), "utf8");

/**
 * @typedef {Record<string, unknown> & { env?: Record<string, Record<string, unknown>> }} WranglerConfig
 */

/**
 * A wrangler.jsonc without its whole-line comments (the only kind the
 * repository's configurations use).
 * @param {string} rel
 * @returns {WranglerConfig}
 */
function wranglerConfig(rel) {
  const text = read(rel)
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("//"))
    .join("\n");
  return JSON.parse(text);
}

/**
 * @param {string} dir
 * @returns {string}
 */
function deployScript(dir) {
  const manifest = /** @type {{ scripts?: Record<string, string> }} */ (
    readJson(join(repoRoot, dir, "package.json"))
  );
  return manifest.scripts?.["deploy"] ?? "";
}

/**
 * Rows of every Markdown table in a document, as trimmed cells without backticks.
 * @param {string} text
 * @returns {string[][]}
 */
function tableRows(text) {
  return text
    .split("\n")
    .filter((line) => line.trimStart().startsWith("|") && !/^\|\s*-/.test(line.trim()))
    .map((line) =>
      line
        .split("|")
        .slice(1, -1)
        .map((cell) => cell.trim().replaceAll("`", "")),
    );
}

/**
 * The section of a Markdown document under a `## heading`, up to the next one.
 * @param {string} text
 * @param {string} heading
 */
function section(text, heading) {
  const start = text.indexOf(`## ${heading}\n`);
  if (start < 0) return "";
  const end = text.indexOf("\n## ", start + 1);
  return end < 0 ? text.slice(start) : text.slice(start, end);
}

/**
 * Upper-case variable names in the first column of a section's tables.
 * @param {string} text
 */
function variableNames(text) {
  return tableRows(text).flatMap(([first = ""]) => first.match(/\b[A-Z][A-Z0-9_]{2,}\b/g) ?? []);
}

const api = wranglerConfig("apps/api/wrangler.jsonc");
const app = wranglerConfig("apps/app/wrangler.jsonc");
const TOP_LEVEL = '--env=""';
const STAGING = "--env staging";
/** The deployed API Worker: its `staging` environment. */
const deployedApi = api.env?.["staging"] ?? {};
/** Bindings an environment does not inherit, so `staging` repeats the top level's. */
const BINDINGS = [
  "d1_databases",
  "r2_buckets",
  "kv_namespaces",
  "analytics_engine_datasets",
  "queues",
  "durable_objects",
  "workflows",
];

describe("the staging deploy", () => {
  it("T-072 the API's deploy applies pending D1 migrations to the deployed database, then deploys", () => {
    const steps = deployScript("apps/api")
      .split("&&")
      .map((step) => step.trim());
    expect(steps).toEqual([
      `wrangler d1 migrations apply DB --remote ${STAGING}`,
      `wrangler deploy ${STAGING}`,
    ]);
    const db = /** @type {{ binding: string, migrations_dir?: string }[]} */ (
      deployedApi["d1_databases"]
    );
    expect(db.find((entry) => entry.binding === "DB")?.migrations_dir).toBe(
      "../../packages/db/migrations",
    );
  });

  it("T-072 the deployed API Worker keeps its name and every top-level binding, and adds Workers AI", () => {
    expect(deployedApi["name"]).toBe(api["name"]);
    for (const key of BINDINGS) expect(deployedApi[key], key).toEqual(api[key]);
    expect(deployedApi["ai"]).toEqual({ binding: "AI" });
    expect(deployedApi["vars"]).toBeUndefined();
    // Only the deployed Worker reaches Workers AI: never the tests or `wrangler dev`.
    expect(api["ai"]).toBeUndefined();
    expect(api["env"]?.["dev"]?.["ai"]).toBeUndefined();
  });

  it("T-045 the deployed API Worker adds Browser Run's BROWSER, which nothing local reaches", () => {
    expect(deployedApi["browser"]).toEqual({ binding: "BROWSER" });
    expect(api["browser"]).toBeUndefined();
    expect(api["env"]?.["dev"]?.["browser"]).toBeUndefined();
  });

  it("T-045 every Durable Object class is created by one append-only migration tag", () => {
    const migrations = /** @type {{ tag: string, new_sqlite_classes?: string[] }[]} */ (
      api["migrations"]
    );
    const tags = migrations.map((migration) => migration.tag);
    expect(new Set(tags).size).toBe(tags.length);
    const created = migrations.flatMap((migration) => migration.new_sqlite_classes ?? []);
    expect(new Set(created).size).toBe(created.length);
    for (const config of [api, deployedApi, api["env"]?.["dev"] ?? {}]) {
      const durable = /** @type {{ bindings?: { class_name: string }[] } | undefined} */ (
        config["durable_objects"]
      );
      const objects = durable?.bindings ?? [];
      for (const { class_name } of objects) expect(created, class_name).toContain(class_name);
      // Migrations are inherited from the top level, never repeated in an environment.
      if (config !== api) expect(config["migrations"]).toBeUndefined();
    }
  });

  it("T-072 both deploys name the deployed Worker, never the local dev environment", () => {
    expect(deployScript("apps/app")).toBe(`wrangler deploy ${TOP_LEVEL}`);
    for (const config of [api, app]) {
      expect(config["workers_dev"]).toBe(true);
      expect(config["keep_vars"]).toBe(true);
      expect(config["env"]?.["dev"]?.["workers_dev"]).toBe(false);
    }
  });

  it("AC-F015-2 the deployed App Worker finds the deployed API Worker by its name (D-024)", () => {
    const appName = /** @type {string} */ (app["name"]);
    const parts = appName.split("-");
    const index = parts.lastIndexOf("app");
    expect(index).toBeGreaterThanOrEqual(0);
    parts[index] = "api";
    expect(api["name"]).toBe(parts.join("-"));
    expect(app["vars"]).toBeUndefined();
    expect(api["vars"]).toBeUndefined();
  });

  it("T-072 the deployed API Worker is bound to every resource in docs/infrastructure.md", () => {
    const deployed = JSON.stringify(deployedApi);
    const rows = tableRows(section(read("docs/infrastructure.md"), "Resources")).slice(1);
    expect(rows.length).toBeGreaterThan(0);
    for (const [name = "", kind = "", id = "", binding = ""] of rows) {
      // KV namespaces are bound by id, D1 by name and id, the rest by name.
      if (kind !== "KV namespace") expect(deployed, name).toContain(`"${name}"`);
      if (kind === "KV namespace" || kind === "D1 database")
        expect(deployed, name).toContain(`"${id}"`);
      // The dead-letter queue is only consumed (T-009), so it has no producer binding.
      if (!name.endsWith("-dead-letters")) expect(deployed, name).toContain(`"${binding}"`);
    }
    const kinds = rows.map(([, kind]) => kind);
    expect(kinds).toContain("Analytics Engine dataset");
  });
});

describe("docs/staging.md", () => {
  const staging = read("docs/staging.md");
  const configuration = read("docs/configuration.md");

  it("T-072 names MASTER_KEY as the only required secret (D-024)", () => {
    expect(variableNames(section(staging, "Required"))).toEqual(["MASTER_KEY"]);
  });

  it("T-072 lists every variable and secret the Workers read, the rest as optional overrides", () => {
    const known = new Set([
      ...variableNames(section(configuration, "Required")),
      ...variableNames(section(configuration, "Optional overrides")),
    ]);
    expect(known.size).toBeGreaterThan(1);
    const optional = new Set(variableNames(section(staging, "Optional overrides")));
    for (const name of known) if (name !== "MASTER_KEY") expect(optional, name).toContain(name);
    expect(optional).not.toContain("MASTER_KEY");
  });

  it("T-072 holds names only, never a value that looks like a key or token", () => {
    for (const text of [staging, read("docs/deploy.md"), read("docs/infrastructure.md")]) {
      expect(text).not.toMatch(/[A-Za-z0-9+/]{43}=/);
      expect(text).not.toMatch(/\b(?:MASTER_KEY|SETUP_TOKEN)\s*=\s*\S/);
    }
  });
});
