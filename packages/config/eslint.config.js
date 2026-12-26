// @ts-check
/**
 * The repository's ESLint configuration. Run from the root with `pnpm lint`.
 * Rule-to-checklist map: see README.md in this package.
 */
import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";
import plugin from "./eslint/plugin.js";
import { policyNumber, readPolicyConstants } from "./src/policy.js";
import { requireRepoRoot } from "./src/workspace.js";

const root = requireRepoRoot(import.meta.dirname);
const FILE_MAX_LINES = policyNumber(readPolicyConstants(root), "FILE_MAX_LINES");

const SOURCE = "**/*.{js,mjs,cjs,jsx,ts,mts,cts,tsx}";
const TYPESCRIPT = "**/*.{ts,mts,cts,tsx}";
const JAVASCRIPT = "**/*.{js,mjs,cjs,jsx}";
const TESTS = [
  "**/*.{test,spec}.{js,mjs,ts,tsx}",
  "**/test/**",
  "**/tests/**",
  "**/e2e/**",
  "**/fixtures/**",
  "**/{vitest,playwright}*.config.{js,mjs,ts,mts}",
];
const UI_SOURCE = ["apps/app/src/**", "apps/site/src/**", "packages/ui/src/**"];

export default defineConfig([
  {
    ignores: [
      "**/dist/",
      "**/.turbo/",
      "**/.wrangler/",
      ".claude/",
      "**/coverage/",
      "design/",
      "docs/",
      "**/*.gen.ts",
      "packages/client/src/generated/",
    ],
  },
  { linterOptions: { reportUnusedDisableDirectives: "error" } },
  { files: [SOURCE], extends: [js.configs.recommended] },
  {
    files: [TYPESCRIPT],
    extends: [tseslint.configs.strictTypeChecked],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: root } },
    rules: {
      "@typescript-eslint/restrict-template-expressions": ["error", { allowNumber: true }],
      "no-undef": "off",
    },
  },
  {
    files: [JAVASCRIPT],
    extends: [tseslint.configs.strict, tseslint.configs.disableTypeChecked],
    languageOptions: { globals: globals.node },
  },
  {
    files: [SOURCE],
    plugins: { ce: plugin },
    rules: {
      "no-console": "error",
      "max-lines": ["error", { max: FILE_MAX_LINES, skipBlankLines: false, skipComments: false }],
      "ce/disable-needs-decision": "error",
      "ce/filename-case": "error",
      "ce/import-boundaries": "error",
      "ce/no-commented-code": "error",
      "ce/no-magic-policy": "error",
      "ce/no-skipped-tests": "error",
      "ce/todo-task-id": "error",
    },
  },
  { files: TESTS, rules: { "ce/no-magic-policy": "off" } },
  {
    files: ["apps/api/**", "apps/app/**", "packages/{adapters,client,db,testing}/**"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "VariableDeclarator[id.name=/^(MS|SECONDS|MINUTES|HOURS|DAYS)_PER_/]",
          message: "Import units of time from @ce/core/time (CR-207).",
        },
      ],
    },
  },
  { files: ["packages/core/src/constants/**"], rules: { "ce/no-magic-policy": "off" } },
  // The core logger is the one place that writes to the console (CL-CODE-06).
  { files: ["packages/core/src/logger/**"], rules: { "no-console": "off" } },
  {
    files: UI_SOURCE,
    ignores: [...TESTS, "packages/ui/src/tokens/**"],
    rules: { "ce/no-raw-design-values": "error" },
  },
  {
    files: ["apps/app/src/**/*.{tsx,jsx}"],
    ignores: TESTS,
    rules: { "ce/no-literal-ui-strings": "error" },
  },
  {
    files: ["apps/app/src/routes/**", "apps/app/src/**/components/**"],
    rules: {
      "no-restricted-globals": [
        "error",
        { name: "fetch", message: "Components get data only through @ce/client hooks (CL-UI-08)." },
        {
          name: "XMLHttpRequest",
          message: "Components get data only through @ce/client hooks (CL-UI-08).",
        },
      ],
    },
  },
]);
