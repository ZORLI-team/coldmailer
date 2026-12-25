#!/usr/bin/env node
// @ts-check
/**
 * `node scripts/switch-domains.mjs` (T-075, F-051): moves an instance from
 * workers.dev to its own domain without a rebuild (docs/DOMAINS.md). It
 * attaches the custom domains to the app and API Workers through Cloudflare's
 * API, then checks the new hosts: the app's `/config.json` names the new API,
 * the API derives its base URL from the new host, and the API lets the new app
 * origin call it. It reads the Workers' variables to find any override that
 * still pins the old hosts; changing those, and the BuildBase and Google
 * consoles, is left to the person and printed as a list.
 *
 * `--dry-run` only reads. `--check` only runs the checks (no token needed).
 * The token comes from CLOUDFLARE_API_TOKEN in the person's shell, as for
 * scripts/setup-cloudflare.mjs; it is never printed or written. Everything
 * outside (the API, the network, output) is passed in, so
 * scripts/__tests__/switch-domains.test.mjs runs it against a fake account.
 */
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import { cloudflareApi, resolveAccount } from "./setup-cloudflare/cloudflare.mjs";
import { prefixProblem } from "./setup-cloudflare/config.mjs";
import { DEFAULT_PREFIX } from "./setup-cloudflare/run.mjs";
import {
  domainsSchema,
  findZone,
  hostProblem,
  overrideProblems,
  recordsSchema,
  siblingApiHost,
  workerVariables,
} from "./switch-domains/account.mjs";
import { checkHosts, consoleSteps } from "./switch-domains/checks.mjs";

export { consoleSteps, hostProblem, overrideProblems, siblingApiHost };

export const USAGE = `Usage: node scripts/switch-domains.mjs --app-host <host> --api-host <host> [--prefix <name>] [--account-id <id>] [--dry-run | --check]

Attaches <app-host> to the Worker <prefix>-app and <api-host> to <prefix>-api
as Cloudflare custom domains, then checks that the app, the API and sign-in's
cross-origin rules answer on the new hosts. Both hosts must be in one zone of
your account, named so the app's first label has "app" where the API's has
"api" (app.example.com and api.example.com), or the app on the bare domain
(example.com and api.example.com). Needs CLOUDFLARE_API_TOKEN in
your shell (Workers Scripts Edit; Zone Read, DNS Edit and Workers Routes
Edit on the zone; docs/DOMAINS.md).

  --app-host    the app's new host, for example app.example.com
  --api-host    the API's new host, for example api.example.com
  --prefix      start of the Worker names (default ${DEFAULT_PREFIX})
  --account-id  the account to use, when the token sees more than one
  --dry-run     only read: print the plan, attach nothing
  --check       only check the new hosts (no token needed)
`;

/** @typedef {{ argv: string[], env: Record<string, string | undefined>, fetch: import("./setup-cloudflare/cloudflare.mjs").Fetch, say: (line: string) => void }} Io */

/** @param {string[]} argv */
function options(argv) {
  return parseArgs({
    args: argv,
    options: {
      "app-host": { type: "string" },
      "api-host": { type: "string" },
      prefix: { type: "string", default: DEFAULT_PREFIX },
      "account-id": { type: "string" },
      "dry-run": { type: "boolean", default: false },
      check: { type: "boolean", default: false },
      help: { type: "boolean", default: false },
    },
    strict: true,
  }).values;
}

/** @param {Io} io @param {string} appOrigin @param {string} apiOrigin @param {string[]} todo */
async function finish(io, appOrigin, apiOrigin, todo) {
  const results = await checkHosts(io.fetch, appOrigin, apiOrigin);
  io.say("Checks:");
  for (const r of results)
    io.say(`  ${r.ok ? "pass" : "FAIL"}  ${r.name}${r.ok ? "" : `: ${r.detail}`}`);
  if (todo.length > 0)
    io.say("Change in the Cloudflare dashboard (Worker > Settings > Variables and Secrets):");
  for (const line of todo) io.say(`  - ${line}`);
  io.say("You do (docs/DOMAINS.md):");
  for (const line of consoleSteps(appOrigin, apiOrigin)) io.say(`  - ${line}`);
  return results.every((r) => r.ok) && todo.length === 0 ? 0 : 1;
}

/** @param {Io} io @returns {Promise<number>} the exit code */
export async function switchDomains(io) {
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
  const appHost = values["app-host"] ?? "";
  const apiHost = values["api-host"] ?? "";
  const prefix = values.prefix ?? DEFAULT_PREFIX;
  const problems = [
    [`--app-host "${appHost}"`, hostProblem(appHost)],
    [`--api-host "${apiHost}"`, hostProblem(apiHost)],
    [`--prefix "${prefix}"`, prefixProblem(prefix)],
    ["--dry-run and --check", values["dry-run"] && values.check ? "use one or the other" : null],
    [
      "--api-host",
      apiHost === siblingApiHost(appHost)
        ? null
        : `the app on ${appHost} looks for its API on ${siblingApiHost(appHost) ?? 'no host (its first label has no "app")'}; name the hosts alike, as app.example.com (or example.com) and api.example.com`,
    ],
  ].filter(([, problem]) => problem !== null);
  if (problems.length > 0) {
    io.say(`${problems.map(([flag, problem]) => `${flag}: ${problem}.`).join("\n")}\n\n${USAGE}`);
    return 2;
  }
  const appOrigin = `https://${appHost}`;
  const apiOrigin = `https://${apiHost}`;
  if (values.check) return finish(io, appOrigin, apiOrigin, []);

  const token = io.env["CLOUDFLARE_API_TOKEN"];
  if (!token) {
    io.say(
      "Set CLOUDFLARE_API_TOKEN in your shell first (docs/DOMAINS.md says which permissions it needs).",
    );
    return 2;
  }
  const dryRun = values["dry-run"] === true;
  const api = cloudflareApi({ token, fetch: io.fetch });
  const account = await resolveAccount(
    api,
    values["account-id"] ?? io.env["CLOUDFLARE_ACCOUNT_ID"],
  );
  io.say(
    `Cloudflare account ${account}, Workers ${prefix}-app and ${prefix}-api${dryRun ? " (dry run: nothing is changed)" : ""}`,
  );

  const appZone = await findZone(api, account, appHost);
  const apiZone = await findZone(api, account, apiHost);
  if (appZone.id !== apiZone.id) {
    io.say(
      `${appHost} is in the zone ${appZone.name} and ${apiHost} in ${apiZone.name}: put both in one zone, so sign-in's cookie works across them.`,
    );
    return 1;
  }
  const appVars = await workerVariables(api, account, `${prefix}-app`);
  const apiVars = await workerVariables(api, account, `${prefix}-api`);
  const attached = domainsSchema.parse(
    await api.get(`/accounts/${account}/workers/domains?zone_id=${appZone.id}`),
  );

  /** @type {{ host: string, worker: string }[]} */
  const toAttach = [];
  /** @type {[string, string][]} */
  const pairs = [
    [appHost, `${prefix}-app`],
    [apiHost, `${prefix}-api`],
  ];
  for (const [host, worker] of pairs) {
    const domain = attached.find((d) => d.hostname === host);
    if (domain && domain.service !== worker) {
      io.say(
        `${host} is already a custom domain of the Worker ${domain.service}: remove it there first.`,
      );
      return 1;
    }
    if (domain) {
      io.say(`  ${"attached".padEnd(14)} ${host} -> ${worker}`);
      continue;
    }
    const records = recordsSchema.parse(
      await api.get(`/zones/${appZone.id}/dns_records?name=${encodeURIComponent(host)}`),
    );
    if (records.length > 0) {
      io.say(
        `${host} already has a DNS record (${records.map((r) => r.type).join(", ")}): Cloudflare cannot add a custom domain over it; delete it first.`,
      );
      return 1;
    }
    toAttach.push({ host, worker });
    io.say(`  ${(dryRun ? "would attach" : "attach").padEnd(14)} ${host} -> ${worker}`);
  }
  const todo = overrideProblems(appVars, apiVars, appOrigin, apiOrigin);
  if (dryRun) {
    if (todo.length > 0) io.say("Would also need changing in the Cloudflare dashboard:");
    for (const line of todo) io.say(`  - ${line}`);
    io.say(
      "Dry run: attached nothing. Do the BuildBase and Google steps of docs/DOMAINS.md, then run again without --dry-run.",
    );
    return 0;
  }
  for (const { host, worker } of toAttach) {
    await api.put(`/accounts/${account}/workers/domains`, {
      hostname: host,
      service: worker,
      zone_id: appZone.id,
      environment: "production",
    });
    io.say(`Attached ${host} to ${worker}; Cloudflare adds its DNS record and certificate.`);
  }
  return finish(io, appOrigin, apiOrigin, todo);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exitCode = await switchDomains({
      argv: process.argv.slice(2),
      env: process.env,
      fetch: (input, init) => fetch(input, init),
      say: (line) => process.stdout.write(`${line}\n`),
    });
  } catch (error) {
    process.stderr.write(
      `switch-domains: ${error instanceof Error ? error.message : String(error)}\n`,
    );
    process.exitCode = 1;
  }
}
