// @ts-check
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { listWorkspacePackages, readJson } from "../src/workspace.js";
import { repoRoot } from "./helpers.js";

/** The allowed runtime dependencies listed under D-018 in docs/plan/DECISIONS.md. */
function allowedDependencies() {
  const text = readFileSync(join(repoRoot, "docs/plan/DECISIONS.md"), "utf8");
  const section = text.split(/^## /m).find((part) => part.startsWith("D-018"));
  if (!section) throw new Error("D-018 is missing from DECISIONS.md");
  return [...section.matchAll(/^- `([^`]+)`$/gm)].map((match) => match[1] ?? "");
}

/**
 * @param {string} name
 * @param {string[]} allowed
 */
function isAllowed(name, allowed) {
  return allowed.some((entry) =>
    entry.endsWith("/*") ? name.startsWith(entry.slice(0, -1)) : name === entry,
  );
}

const manifests = [
  { dir: ".", manifest: readJson(join(repoRoot, "package.json")) },
  ...listWorkspacePackages(repoRoot),
];

describe("dependencies", () => {
  const allowed = allowedDependencies();

  it("reads D-018's list", () => {
    expect(allowed).toEqual(expect.arrayContaining(["@ce/*", "hono", "zod", "drizzle-orm"]));
  });

  it.each(manifests.map(({ dir, manifest }) => [dir, manifest]))(
    "CL-CODE-09 %s has only the runtime dependencies D-018 allows",
    (_dir, manifest) => {
      const runtime = ["dependencies", "peerDependencies", "optionalDependencies"].flatMap(
        (field) => Object.keys(/** @type {Record<string, string>} */ (manifest[field] ?? {})),
      );
      expect(runtime.filter((name) => !isAllowed(name, allowed))).toEqual([]);
    },
  );

  it.each(manifests.map(({ dir, manifest }) => [dir, manifest]))(
    "%s links internal packages from the workspace and stays private",
    (_dir, manifest) => {
      expect(manifest["private"]).toBe(true);
      for (const field of ["dependencies", "devDependencies"]) {
        const deps = /** @type {Record<string, string>} */ (manifest[field] ?? {});
        for (const [name, version] of Object.entries(deps)) {
          if (name.startsWith("@ce/")) expect(version, name).toBe("workspace:*");
        }
      }
    },
  );
});
