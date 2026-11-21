# @ce/config

Shared TypeScript, ESLint and Prettier settings, the repository's own lint rules, and the tools behind `pnpm verify`. Written as checked JavaScript (`// @ts-check`), so every tool loads it without a build step.

## TypeScript presets

| Preset | For |
| --- | --- |
| `@ce/config/tsconfig/base.json` | Every package: `strict`, `noUncheckedIndexedAccess`, bundler resolution, no emit |
| `@ce/config/tsconfig/react.json` | Browser code: adds the DOM libraries and `react-jsx` |
| `@ce/config/tsconfig/node.json` | Tooling in checked JavaScript |

Each package's `tsconfig.json` extends one preset; Worker packages add `@cloudflare/workers-types`. `ce-typecheck` runs `tsc --noEmit` in a package and passes a package that has no sources yet.

## Lint rules and the checklists they enforce

`pnpm lint` runs ESLint from the root with `eslint.config.js`. Editors need the same file: point the ESLint extension at `packages/config/eslint.config.js` (for VS Code, `"eslint.options": { "overrideConfigFile": "packages/config/eslint.config.js" }`).

| Rule | Checklist | What it stops |
| --- | --- | --- |
| `ce/import-boundaries` | CL-ARCH-01, CL-ARCH-04, CL-ARCH-05 | Imports across a forbidden edge of the package graph in `docs/ARCHITECTURE.md`, imports from `apps/*`, relative paths into another package, `@ce/testing` in shipped code, provider SDKs outside `packages/adapters`, Drizzle outside `packages/db`, the BuildBase server SDK or root entry outside its facade (`@buildbase/sdk/react` anywhere in the API), `lucide-react` outside `@ce/ui`, packages removed by D-023, analytics and error trackers |
| `ce/no-magic-policy` | CL-CODE-03 | Redefining a constant from `docs/plan/CONSTANTS.md`; number literals in policy-like names (cap, limit, ttl, delay, retries, window, seconds...); literal durations in timers and `step.sleep` |
| `max-lines` | CL-CODE-07 | Files longer than `FILE_MAX_LINES`, read from `docs/plan/CONSTANTS.md` |
| `ce/filename-case` | CL-CODE-07 | Names that are not kebab-case (TanStack Router marks allowed under `apps/app/src/routes/`) |
| `ce/todo-task-id` | CL-CODE-08 | A TODO, FIXME, XXX or HACK without a task id |
| `ce/no-commented-code` | CL-CODE-08 | Commented-out code |
| `ce/disable-needs-decision` | CL-CODE-02 | An `eslint-disable` comment that does not name a decision (`-- D-0xx`) |
| `no-console` | CL-CODE-06 | Console output outside the core logger (`packages/core/src/logger/`) |
| `@typescript-eslint/strict-type-checked` | CL-CODE-01 | `any`, non-null assertions, floating promises and the rest of the strict set |
| `ce/no-skipped-tests` | CL-TEST-05 | `.skip`, `.only`, `.todo`, `.fails`, `.skipIf`, `.runIf`, `xit` and similar |
| `ce/no-raw-design-values` | CL-UI-01 | Hex and functional colours, Tailwind arbitrary values and literal `style` values in `apps/app`, `apps/site` and `packages/ui` |
| `ce/no-literal-ui-strings` | CL-UI-07 | Words written straight into JSX in `apps/app` instead of `messages/en.json` |
| `no-restricted-globals` | CL-UI-08 | `fetch` in app routes and components |

The package graph the boundary rule enforces is data in `eslint/graph.js`; change it only together with `docs/ARCHITECTURE.md`.

## Other checks

- `ce-budget` (`pnpm budget`): builds the API Worker and the app into a temporary folder and checks their gzip sizes against `API_BUNDLE_MAX_KB` and `APP_INITIAL_JS_MAX_KB` (CL-PERF-01). An app without a build config yet is reported as skipped.
- `ce-run-if <file> <command>`: runs a package script only once the file it needs exists, so scripts written ahead of a task do not fail before it.
- `test/dependencies.test.js`: every runtime dependency is on D-018's list (CL-CODE-09).
- `test/verify.test.js`: `pnpm verify` runs every step and each Worker's build command runs it first (AC-F001-3).
- `test/typescript.test.js`: every workspace package type-checks in strict mode (AC-F001-4).

Policy numbers used by tooling are read from `docs/plan/CONSTANTS.md` by `src/policy.js`, never written twice.
