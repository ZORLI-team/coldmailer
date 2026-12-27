// @ts-check
// CR-162: the API's configuration made during a Cloudflare build. Nothing
// reaches Cloudflare and no file is written.
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { readJson } from "../src/workspace.js";
import { repoRoot } from "./helpers.js";

// The scripts live outside every package, so they are loaded by path; the casts keep their types.
/** @type {typeof import("../../../scripts/setup-cloudflare/config.mjs")} */
const config = await import(
  pathToFileURL(join(repoRoot, "scripts/setup-cloudflare/config.mjs")).href
);
/** @type {typeof import("../../../scripts/setup-cloudflare/build-config.mjs")} */
const { buildApiConfig } = await import(
  pathToFileURL(join(repoRoot, "scripts/setup-cloudflare/build-config.mjs")).href
);
const { readWranglerConfig } = config;

describe("CR-162 the API's configuration written during a Cloudflare build", () => {
  const api = readWranglerConfig(join(repoRoot, "apps/api/wrangler.jsonc"));
  const D1 = "11111111-1111-4111-8111-111111111111";
  const KV = "22222222222242228222222222222222";
  const env = { SELF_HOST_D1_ID: D1, SELF_HOST_KV_ID: KV, WORKERS_CI_BRANCH: "main" };

  it("CR-162 is the configuration the setup script writes for the same ids", () => {
    const ids = new Map([
      ["d1:zorli", D1],
      ["kv:zorli-cache", KV],
    ]);
    expect(buildApiConfig(api, env)).toEqual(config.selfHostApiConfig(api, "zorli", ids));
  });

  it("CR-162 refuses a missing or malformed id, naming its variable and not its value", () => {
    expect(() => buildApiConfig(api, { ...env, SELF_HOST_D1_ID: undefined })).toThrow(
      /SELF_HOST_D1_ID/,
    );
    expect(() => buildApiConfig(api, { ...env, SELF_HOST_KV_ID: "nonsense" })).toThrow(
      /^(?!.*nonsense).*SELF_HOST_KV_ID/,
    );
  });

  it("CR-162 refuses to deploy a branch other than main", () => {
    expect(() => buildApiConfig(api, { ...env, WORKERS_CI_BRANCH: "feature" })).toThrow(/feature/);
  });

  it("CR-242 runs the API near its database, in the region named when there is one", () => {
    expect(buildApiConfig(api, env)["placement"]).toEqual({ mode: "smart" });
    expect(buildApiConfig(api, { ...env, SELF_HOST_REGION: "aws:eu-central-1" })).toEqual({
      ...buildApiConfig(api, env),
      placement: { region: "aws:eu-central-1" },
    });
    expect(() => buildApiConfig(api, { ...env, SELF_HOST_REGION: "nonsense" })).toThrow(
      /^(?!.*nonsense).*SELF_HOST_REGION/,
    );
  });

  it("CR-162 the build's deploy command writes the file before it deploys", () => {
    const scripts = /** @type {{ scripts: Record<string, string> }} */ (
      readJson(join(repoRoot, "apps/api/package.json"))
    ).scripts;
    expect(scripts["deploy:build"]).toBe(
      "node ../../scripts/write-self-host-config.mjs && pnpm run deploy:self-host",
    );
  });
});
