// @ts-check
/**
 * What `node scripts/setup-cloudflare.mjs` does (T-066, AC-F051-1): finds or
 * creates every Cloudflare resource the Workers need in the self-hoster's
 * account, writes the two self-host Wrangler configurations, optionally
 * deploys (migrations first, AC-F051-2), and prints what it did. Running it
 * again creates nothing that exists. Everything outside (the API, commands,
 * files, output) is passed in, so tests run it against a fake account.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import {
  cloudflareApi,
  deployedState,
  KINDS,
  resolveAccount,
  workersSubdomain,
} from "./cloudflare.mjs";
import {
  prefixProblem,
  readWranglerConfig,
  resourcePlan,
  SELF_HOST_CONFIG,
  selfHostApiConfig,
  selfHostAppConfig,
} from "./config.mjs";

/**
 * The default start of every resource name: DEFAULT_RESOURCE_PREFIX in
 * @ce/brand (packages/brand/src/identifiers.ts), written out so this script
 * runs on plain Node. An identifier, not the brand: instances already made
 * keep their names (existingPrefix below). The brand's
 * tests check the two match.
 */
export const DEFAULT_PREFIX = "zorli";
export const USAGE = `Usage: node scripts/setup-cloudflare.mjs [--prefix <name>] [--account-id <id>] [--location <hint>] [--dry-run] [--deploy]

Creates the D1 database, R2 bucket, KV namespace, Queues, Vectorize index and
AI Gateway the Workers need in your Cloudflare account (what exists is kept),
writes apps/api/${SELF_HOST_CONFIG} and apps/app/${SELF_HOST_CONFIG}, and with
--deploy deploys both Workers (D1 migrations first), which creates the Durable
Object namespaces and Workflows. Needs CLOUDFLARE_API_TOKEN in your shell
(permissions: docs/self-hosting/README.md).

  --prefix      start of every name (default: the one in apps/api/${SELF_HOST_CONFIG}, else ${DEFAULT_PREFIX}): Workers <prefix>-api and <prefix>-app
  --account-id  the account to use, when the token sees more than one
  --location    D1 and R2 location hint, for example weur or enam
  --dry-run     only read: print what would be created, change and write nothing
  --deploy      after setup, deploy the API (migrations first) and the app
`;

/**
 * @typedef {{
 *   argv: string[],
 *   env: Record<string, string | undefined>,
 *   root: string,
 *   fetch: import("./cloudflare.mjs").Fetch,
 *   run: (command: string, args: string[], env: Record<string, string | undefined>) => number,
 *   write: (path: string, text: string) => void,
 *   say: (line: string) => void,
 * }} Io
 */

/** @param {string[]} argv */
function options(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      prefix: { type: "string" },
      "account-id": { type: "string" },
      location: { type: "string" },
      "dry-run": { type: "boolean", default: false },
      deploy: { type: "boolean", default: false },
      help: { type: "boolean", default: false },
    },
    strict: true,
  });
  return values;
}

/**
 * The prefix this copy was set up with, from the API's self-host
 * configuration, so an upgrade run without --prefix keeps the instance's
 * names when the default changes (CR-152) instead of making a second one.
 * @param {string} root
 * @returns {string | undefined}
 */
function existingPrefix(root) {
  const path = join(root, "apps/api", SELF_HOST_CONFIG);
  if (!existsSync(path)) return undefined;
  const name = readWranglerConfig(path)["name"];
  if (typeof name !== "string" || !name.endsWith("-api"))
    throw new Error(`${path} has no Worker name ending in -api; pass --prefix`);
  return name.slice(0, -"-api".length);
}

/** @type {[string, string[]][]} The deploy, in order: the API applies pending migrations before it deploys (AC-F051-2). */
export const DEPLOY_STEPS = [
  ["pnpm", ["--filter", "@ce/api", "run", "deploy:self-host"]],
  ["pnpm", ["--filter", "@ce/app", "build"]],
  ["pnpm", ["--filter", "@ce/app", "run", "deploy:self-host"]],
];

/**
 * @param {Io} io
 * @returns {Promise<number>} the exit code
 */
export async function setupCloudflare(io) {
  /** @type {ReturnType<typeof options>} */
  let values;
  try {
    values = options(io.argv);
  } catch (error) {
    io.say(`${error instanceof Error ? error.message : String(error)}\n\n${USAGE}`);
    return 2;
  }
  if (values.help) {
    io.say(USAGE);
    return 0;
  }
  const prefix = values.prefix ?? existingPrefix(io.root) ?? DEFAULT_PREFIX;
  const problem = prefixProblem(prefix);
  if (problem !== null) {
    io.say(`--prefix "${prefix}": ${problem}.`);
    return 2;
  }
  if (values["dry-run"] && values.deploy) {
    io.say("--dry-run and --deploy cannot be used together.");
    return 2;
  }
  const token = io.env["CLOUDFLARE_API_TOKEN"];
  if (!token) {
    io.say(
      "Set CLOUDFLARE_API_TOKEN in your shell first (docs/self-hosting/README.md says which permissions it needs).",
    );
    return 2;
  }
  const dryRun = values["dry-run"] === true;
  const apiConfigPath = join(io.root, "apps/api/wrangler.jsonc");
  const appConfigPath = join(io.root, "apps/app/wrangler.jsonc");
  const apiBase = readWranglerConfig(apiConfigPath);
  const appBase = readWranglerConfig(appConfigPath);
  const plan = resourcePlan(apiBase, prefix);

  const api = cloudflareApi({ token, fetch: io.fetch });
  const account = await resolveAccount(
    api,
    values["account-id"] ?? io.env["CLOUDFLARE_ACCOUNT_ID"],
  );
  io.say(
    `Cloudflare account ${account}, prefix "${prefix}"${dryRun ? " (dry run: nothing is changed)" : ""}`,
  );

  /** @type {Map<string, string>} */
  const ids = new Map();
  let created = 0;
  for (const resource of plan.create) {
    const kind = KINDS[resource.kind];
    let id = await kind.find(api, account, resource.name);
    let state = "exists";
    if (id === null && dryRun) {
      state = "would create";
    } else if (id === null) {
      id = await kind.create(api, account, resource.name, { location: values.location });
      state = "created";
      created += 1;
    }
    if (id !== null) ids.set(`${resource.kind}:${resource.name}`, id);
    const shownId = id !== null && id !== resource.name ? `  ${id}` : "";
    io.say(`  ${state.padEnd(12)} ${kind.label.padEnd(16)} ${resource.name}${shownId}`);
  }
  io.say(
    `Made on deploy by Cloudflare: ${plan.onDeploy
      .map(
        (item) =>
          `${item.kind === "durable_object" ? "Durable Object" : item.kind === "workflow" ? "Workflow" : "Analytics Engine dataset (first write)"} ${item.name}`,
      )
      .join(", ")}.`,
  );
  // AC-F053-2 (T-067, CR-097): R2 has no object versioning to turn on
  // (PutBucketVersioning is not implemented); say so instead of failing.
  for (const bucket of plan.create.filter((resource) => resource.kind === "r2"))
    io.say(
      `R2 bucket ${bucket.name}: Cloudflare R2 has no object versioning to turn on; docs/operations/restore.md says how its objects are kept and restored.`,
    );
  if (dryRun) {
    io.say(`Dry run: would write apps/api/${SELF_HOST_CONFIG} and apps/app/${SELF_HOST_CONFIG}.`);
    return 0;
  }

  const apiOut = join(io.root, "apps/api", SELF_HOST_CONFIG);
  const appOut = join(io.root, "apps/app", SELF_HOST_CONFIG);
  io.write(apiOut, await configText(selfHostApiConfig(apiBase, prefix, ids), apiOut));
  io.write(appOut, await configText(selfHostAppConfig(appBase, prefix), appOut));
  io.say(
    `Created ${created} resource(s). Wrote apps/api/${SELF_HOST_CONFIG} and apps/app/${SELF_HOST_CONFIG}.`,
  );

  // The flags this run was given, so the printed follow-up command acts on
  // the same names and account (a bare `--deploy` would use the default prefix).
  const sameFlags = [
    ...(prefix === DEFAULT_PREFIX ? [] : [`--prefix ${prefix}`]),
    ...(values["account-id"] === undefined ? [] : [`--account-id ${values["account-id"]}`]),
    ...(values.location === undefined ? [] : [`--location ${values.location}`]),
  ]
    .map((flag) => ` ${flag}`)
    .join("");
  const subdomain = await workersSubdomain(api, account);
  const host = subdomain === null ? "<your subdomain>.workers.dev" : `${subdomain}.workers.dev`;
  const apiWorker = `${prefix}-api`;
  if (values.deploy) {
    const childEnv = { ...io.env, CLOUDFLARE_ACCOUNT_ID: account };
    for (const [command, args] of DEPLOY_STEPS) {
      io.say(`$ ${command} ${args.join(" ")}`);
      const status = io.run(command, args, childEnv);
      if (status !== 0) {
        io.say(
          `That step failed (exit ${status}); nothing after it ran. Fix it and run the script again with --deploy.`,
        );
        return 1;
      }
    }
    const deployed = await deployedState(api, account, apiWorker);
    io.say(
      `Deployed. Durable Object namespaces: ${deployed.durableObjects.join(", ") || "none"}. Workflows: ${deployed.workflows.join(", ") || "none"}.`,
    );
    io.say(
      deployed.masterKeySet
        ? "MASTER_KEY is set on the API Worker."
        : `MASTER_KEY is not set yet: make one with \`openssl rand -base64 32\`, keep a copy, then run \`pnpm --filter @ce/api exec wrangler secret put MASTER_KEY --config ${SELF_HOST_CONFIG}\` and paste it.`,
    );
  }
  io.say("Next:");
  if (!values.deploy)
    io.say(
      `  - Deploy: \`node scripts/setup-cloudflare.mjs${sameFlags} --deploy\`, or let Cloudflare do it (docs/self-hosting/automatic-deploys.md).`,
    );
  io.say(
    `  - Keep apps/api/${SELF_HOST_CONFIG} and apps/app/${SELF_HOST_CONFIG}: commit them if your repository is private; if it is public, leave them on this computer.`,
  );
  io.say(
    `  - Open https://${prefix}-app.${host} and follow the setup page; the setup code is in ${apiWorker}'s logs (\`pnpm --filter @ce/api exec wrangler tail ${apiWorker}\`).`,
  );
  io.say(`  - Settings, AI models, AI Gateway: account id ${account}, gateway id ${prefix}.`);
  return 0;
}

const HEADER = [
  "// Written by scripts/setup-cloudflare.mjs (docs/self-hosting/README.md) for",
  "// this account's resources. Commit it if your repository is private; if it",
  "// is public, keep it on your computer. Run the script again after an upgrade",
  "// instead of editing it by hand. No secret is kept here: MASTER_KEY is set",
  "// on the Worker (wrangler secret put).",
];

/**
 * The file's text, formatted by the repository's Prettier settings so that
 * `pnpm verify` accepts it in the self-hoster's copy.
 * @param {import("./config.mjs").WranglerConfig} config
 * @param {string} path where it will be written, for Prettier's settings
 * @returns {Promise<string>}
 */
async function configText(config, path) {
  const prettier = await import("prettier");
  const text = `${HEADER.join("\n")}\n${JSON.stringify(config, null, 2)}\n`;
  const options = (await prettier.resolveConfig(path)) ?? {};
  return prettier.format(text, { ...options, filepath: path });
}
