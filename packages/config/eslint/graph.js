// @ts-check
/**
 * The package graph from docs/ARCHITECTURE.md ("Monorepo layout and import
 * rules"), as data for the import-boundaries rule. Change it only together
 * with that document.
 */

/** Folder of each workspace package, relative to the repository root. */
export const PACKAGE_DIRS = /** @type {const} */ ({
  "@ce/app": "apps/app",
  "@ce/api": "apps/api",
  "@ce/site": "apps/site",
  "@ce/core": "packages/core",
  "@ce/db": "packages/db",
  "@ce/adapters": "packages/adapters",
  "@ce/ui": "packages/ui",
  "@ce/brand": "packages/brand",
  "@ce/client": "packages/client",
  "@ce/testing": "packages/testing",
  "@ce/config": "packages/config",
});

/**
 * How a package may use another: "any" import, "types" (type-only imports),
 * "types+constants" (type-only, plus values from the subpaths of plain
 * data and pure rules the rule import-boundaries lists), or
 * "token-values" (only the generated design-token values, no React).
 * @typedef {"any" | "types" | "types+constants" | "token-values"} EdgeKind
 */

/**
 * Internal imports each package may make. A missing pair is forbidden.
 * "root" covers files outside apps/ and packages/ (scripts, root config).
 * @type {Record<string, Record<string, EdgeKind>>}
 */
export const ALLOWED_EDGES = {
  "@ce/app": {
    "@ce/ui": "any",
    "@ce/client": "any",
    "@ce/core": "types+constants",
    "@ce/brand": "any",
  },
  "@ce/api": {
    "@ce/core": "any",
    "@ce/db": "any",
    "@ce/adapters": "any",
    "@ce/brand": "any",
    "@ce/ui": "token-values",
  },
  "@ce/site": { "@ce/ui": "any", "@ce/brand": "any" },
  "@ce/core": {},
  "@ce/db": { "@ce/core": "any" },
  "@ce/adapters": { "@ce/core": "any", "@ce/brand": "any" },
  "@ce/ui": { "@ce/brand": "any" },
  "@ce/brand": {},
  "@ce/client": { "@ce/core": "types" },
  "@ce/testing": { "@ce/core": "any", "@ce/db": "any" },
  "@ce/config": {},
  root: {
    "@ce/core": "any",
    "@ce/db": "any",
    "@ce/adapters": "any",
    "@ce/testing": "any",
    "@ce/client": "any",
    "@ce/brand": "any",
  },
};

/** @ce/testing is development-only: allowed in tests and tooling, never in shipped code. */
export const DEV_ONLY_PACKAGE = "@ce/testing";

/**
 * Outside modules that only some folders may import. `allowedIn` holds
 * folder prefixes relative to the root; an empty list means nowhere.
 * @typedef {object} RestrictedModule
 * @property {RegExp} pattern
 * @property {string[]} allowedIn
 * @property {string} reason
 */

/** @type {RestrictedModule[]} */
export const RESTRICTED_MODULES = [
  {
    pattern: /^drizzle-(orm|kit)(\/|$)/,
    allowedIn: ["packages/db/"],
    reason: "D1 is reached only through the scoped repository in @ce/db.",
  },
  {
    pattern: /^@buildbase\/sdk\/(server|mcp)(\/|$)/,
    allowedIn: ["apps/api/src/platform/buildbase/", "packages/testing/"],
    reason: "Only the BuildBase facade (apps/api/src/platform/buildbase) imports the server SDK.",
  },
  {
    pattern: /^@buildbase\/sdk$/,
    allowedIn: ["apps/api/src/platform/buildbase/", "apps/app/", "packages/testing/"],
    reason:
      "The root SDK entry (session client, AuthApi, webhook check) is for the app and the BuildBase facade only (CR-011).",
  },
  {
    pattern: /^@buildbase\/sdk(\/|$)/,
    allowedIn: ["apps/app/", "packages/testing/"],
    reason: "The app uses @buildbase/sdk/react; the API reaches BuildBase only through its facade.",
  },
  {
    pattern: /^lucide-react(\/|$)/,
    allowedIn: ["packages/ui/"],
    reason: "Icons come only from the @ce/ui icons module (decision D-023).",
  },
  {
    pattern:
      /^(googleapis|google-auth-library|@googleapis\/|@google-cloud\/|@google\/genai|@google\/generative-ai|@microsoft\/microsoft-graph-client|@azure\/|openai|@anthropic-ai\/|ai$|@ai-sdk\/|@mistralai\/|cohere-ai|groq-sdk|nodemailer|imapflow|@aws-sdk\/|resend|mailgun\.js|@sendgrid\/|postmark|exa-js|@hubspot\/|@slack\/|cloudflare$|stripe)/,
    allowedIn: ["packages/adapters/"],
    reason: "Provider SDKs are called only from packages/adapters.",
  },
  {
    pattern: /^(axios|@radix-ui\/react-icons|react-top-loading-bar)(\/|$)/,
    allowedIn: [],
    reason: "Removed by decision D-023.",
  },
  {
    pattern:
      /^(@sentry\/|posthog-|mixpanel|@segment\/|@datadog\/|@vercel\/analytics|logrocket|@amplitude\/|@bugsnag\/|@rollbar\/|rollbar$)/,
    allowedIn: [],
    reason: "No analytics or error trackers: only the outside services in AGENTS.md are allowed.",
  },
];
