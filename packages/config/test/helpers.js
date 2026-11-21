// @ts-check
/** Shared helpers for linting snippets as if they lived at a path in the repository. */
import { ESLint, RuleTester } from "eslint";
import { join } from "node:path";
import tseslint from "typescript-eslint";
import { describe, it } from "vitest";
import plugin from "../eslint/plugin.js";
import { requireRepoRoot } from "../src/workspace.js";

export const repoRoot = requireRepoRoot(import.meta.dirname);
export const realConfigFile = join(repoRoot, "packages/config/eslint.config.js");

RuleTester.describe = describe;
RuleTester.it = it;

/** A RuleTester that parses TypeScript and JSX. */
export function ruleTester() {
  return new RuleTester({
    languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } } },
  });
}

/**
 * Absolute path for a repository-relative path.
 * @param {string} rel
 * @returns {string}
 */
export function at(rel) {
  return join(repoRoot, rel);
}

/**
 * Lints `code` as the file at `rel` with only the given `ce/*` rules on.
 * @param {string} rel
 * @param {string} code
 * @param {Record<string, "error">} rules
 * @returns {Promise<import("eslint").Linter.LintMessage[]>}
 */
export async function lintWithRules(rel, code, rules) {
  const eslint = new ESLint({
    cwd: repoRoot,
    overrideConfigFile: true,
    overrideConfig: [
      {
        files: ["**/*.{js,mjs,jsx,ts,mts,tsx}"],
        languageOptions: {
          parser: tseslint.parser,
          parserOptions: { ecmaFeatures: { jsx: true } },
        },
        plugins: { ce: plugin },
        rules,
      },
    ],
  });
  const [result] = await eslint.lintText(code, { filePath: at(rel) });
  return result?.messages ?? [];
}

/**
 * Lints `code` as the file at `rel` with the repository's real configuration.
 * Use a .js path: type-aware rules need files that exist on disk.
 * @param {string} rel
 * @param {string} code
 * @returns {Promise<import("eslint").Linter.LintMessage[]>}
 */
export async function lintWithRealConfig(rel, code) {
  const eslint = new ESLint({ cwd: repoRoot, overrideConfigFile: realConfigFile });
  const [result] = await eslint.lintText(code, { filePath: at(rel) });
  return result?.messages ?? [];
}
