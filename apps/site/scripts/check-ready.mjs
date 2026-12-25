// @ts-check
/**
 * Fails a build that still has a gap: a company detail the legal
 * pages name, or the app's address (src/lib/details.ts marks each gap with
 * `data-missing`).
 *
 * Usage: node scripts/check-ready.mjs dist
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * The build variables the built site at `dist` still needs, sorted.
 * @param {string} dist
 * @returns {string[]}
 */
export function missingDetails(dist) {
  const pages = readdirSync(dist, { recursive: true, encoding: "utf8" }).filter((file) =>
    file.endsWith(".html"),
  );
  const found = pages.flatMap((file) =>
    [...readFileSync(join(dist, file), "utf8").matchAll(/data-missing="(\w+)"/g)].map(
      (match) => match[1] ?? "",
    ),
  );
  return [...new Set(found)].sort();
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dist = process.argv[2] ?? "dist";
  const missing = existsSync(join(dist, "index.html")) ? missingDetails(dist) : undefined;
  if (missing === undefined) process.stderr.write("There is no build. Run the build first.\n");
  else if (missing.length > 0)
    process.stderr.write(
      `The build is not ready to publish. Set these build variables and build again: ${missing.join(", ")} (docs/deploy.md, "The site").\n`,
    );
  process.exit(missing?.length === 0 ? 0 : 1);
}
