// @ts-check
/**
 * Configuration comes from one place (CR-153). The API reads its environment
 * only in `apps/api/src/config`, addresses of outside services that code
 * calls are written once, and docs/configuration.md names every variable,
 * secret and settings section, so nothing can be configured that is not
 * documented.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { repoRoot } from "./helpers.js";

const WORKER_ENV = "apps/api/src/config/worker-env.ts";
const SKIPPED_FOLDERS = new Set(["node_modules", "dist", "coverage"]);

/** Set by the operating system or a CI provider, not by this product. */
const OUTSIDE_VARIABLES = new Set(["PATH"]);

/**
 * @param {string} dir Repository-relative folder.
 * @returns {string[]} The repository-relative source files under it.
 */
function sources(dir) {
  /** @type {string[]} */
  const files = [];
  /** @param {string} abs */
  const walk = (abs) => {
    for (const entry of readdirSync(abs, { withFileTypes: true })) {
      if (SKIPPED_FOLDERS.has(entry.name) || entry.name.startsWith(".")) continue;
      const path = join(abs, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (/\.(ts|tsx|js|mjs)$/.test(entry.name)) files.push(relative(repoRoot, path));
    }
  };
  walk(join(repoRoot, dir));
  return files;
}

/** @param {string} file */
const read = (file) => readFileSync(join(repoRoot, file), "utf8");

/** @param {string} file */
const isTestCode = (file) => /\.test\.|\/fixtures\/|\/test\//.test(file);

/** @param {string} text */
const withoutComments = (text) =>
  text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");

/**
 * @param {string} text
 * @param {RegExp} pattern With one group, and the g flag.
 */
const captures = (text, pattern) => [...text.matchAll(pattern)].map((match) => match[1] ?? "");

const apiCode = sources("apps/api/src").filter((file) => !isTestCode(file));
const shippedCode = [
  ...apiCode,
  ...["apps/app/src", "apps/app/worker", "packages/core/src", "packages/adapters/src"]
    .flatMap(sources)
    .filter((file) => !isTestCode(file)),
];
const documentation = read("docs/configuration.md");

/** The names in a list that docs/configuration.md does not mention. @param {string[]} names */
const undocumented = (names) => names.filter((name) => !documentation.includes(`\`${name}\``));

describe("central configuration", () => {
  it("CR-153 only config/worker-env.ts reads the Worker's environment outside a request", () => {
    const readers = apiCode.filter((file) => {
      const text = withoutComments(read(file));
      return (
        /import\(\s*"cloudflare:workers"\s*\)/.test(text) ||
        /import\s*\{[^}]*\benv\b[^}]*\}\s*from\s*"cloudflare:workers"/.test(text)
      );
    });
    expect(readers).toEqual([WORKER_ENV]);
  });

  it("CR-153 the addresses of BuildBase and Cloudflare's API are written once", () => {
    for (const [address, home] of [
      ["https://api.console.buildbase.app", "packages/core/src/deployment/index.ts"],
      ["https://api.cloudflare.com/client/v4", "apps/api/src/platform/cloudflare/api.ts"],
    ]) {
      const holders = shippedCode.filter((file) => {
        const text = withoutComments(read(file));
        return text.includes(`= "${address}"`) || text.includes(`= "${address}/"`);
      });
      expect(holders, address).toEqual([home]);
    }
  });

  it("CR-153 docs/configuration.md names every variable and secret of the API Worker", () => {
    const env = read("apps/api/src/config/env.ts");
    const blocks = captures(
      env,
      /export interface Worker(?:Variables|Secrets) \{([\s\S]*?)\n\}/g,
    ).join("\n");
    const names = captures(withoutComments(blocks), /^\s*([A-Z][A-Z0-9_]+)\?:/gm);
    expect(names).toContain("MASTER_KEY");
    expect(names).toContain("SEND_RECIPIENT_ALLOWLIST");
    expect(undocumented(names)).toEqual([]);
  });

  it("CR-153 docs/configuration.md names every settings section", () => {
    const keys = apiCode.flatMap((file) => {
      const text = read(file);
      return captures(text, /defineSettingsSection\(\{\s*key:\s*([^,]+),/g).map((key) => {
        if (key.startsWith('"')) return key.slice(1, -1);
        return captures(text, new RegExp(`const ${key} = "([^"]+)"`, "g"))[0] ?? `${file}: ${key}`;
      });
    });
    expect(keys.length).toBeGreaterThan(10);
    expect(undocumented(keys)).toEqual([]);
  });

  it("CR-153 docs/configuration.md names every variable the scripts and checks read", () => {
    const names = [
      ...captures(read("scripts/e2e-real/lib/config.mjs"), /\bname: "([A-Z][A-Z0-9_]+)"/g),
      ...["apps", "packages", "scripts"]
        .flatMap(sources)
        .flatMap((file) =>
          captures(
            withoutComments(read(file)),
            /\b(?:process|io)\.env(?:\.|\[")([A-Z][A-Z0-9_]+)/g,
          ),
        ),
      "FAKE_BUILDBASE_PORT",
      "FAKE_MODELS_PORT",
    ].filter((name) => name !== "" && !OUTSIDE_VARIABLES.has(name));
    expect(names).toContain("CLOUDFLARE_API_TOKEN");
    expect(names).toContain("TEST_SENDER_EMAIL");
    expect(undocumented([...new Set(names)])).toEqual([]);
  });
});
