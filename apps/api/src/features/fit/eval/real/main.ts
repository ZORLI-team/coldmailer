/**
 * `pnpm eval:real` (T-049 step 4; CR-052, CR-054; angles T-081, CR-075;
 * suggested commitments CR-133): scores triage, drafting, fit, angles and
 * suggested commitments with the real model, staging's
 * Workers AI, on the owner's sets in `data/eval/` (docs/EVALUATION-DATA.md),
 * and prints the results for the gate notes. It runs by hand, outside `pnpm verify`, on Node (which runs
 * this TypeScript directly), started by `scripts/eval-real/run.mjs`.
 *
 * Settings, from the shell (never from the Worker, D-024):
 * - CLOUDFLARE_ACCOUNT_ID: the Cloudflare account staging runs on;
 * - CLOUDFLARE_API_TOKEN: a token that may use Workers AI on it;
 * - EVAL_MODEL (optional): the Workers AI model, else the built-in default.
 *
 * Options: `--only=triage,drafting,fit,angles,suggestions`, `--limit=<n>` (the first n
 * cases of each set), `--synthetic` (the synthetic sets, as a smoke test;
 * never a gate result), `--json` (the results as JSON after the report).
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { WORKERS_AI_SMALL } from "@ce/adapters/models";
import { reportText } from "./report.ts";
import { REAL_PARTS, runRealEvaluation, type RealPart, type SetFile } from "./run.ts";
import { restBinding } from "./workers-ai.ts";

const ROOT = fileURLToPath(new URL("../../../../../../../", import.meta.url).href);
const DATE_LENGTH = 10;

function filesIn(folder: string, ending: string): SetFile[] {
  let names: string[];
  try {
    names = readdirSync(folder);
  } catch {
    return [];
  }
  return names
    .filter((name) => name.endsWith(ending))
    .sort()
    .map((name) => ({ file: join(folder, name), text: readFileSync(join(folder, name), "utf8") }));
}

function option(name: string): string | null {
  const found = process.argv.find((arg) => arg === `--${name}` || arg.startsWith(`--${name}=`));
  if (found === undefined) return null;
  return found.includes("=") ? found.slice(found.indexOf("=") + 1) : "";
}

function fail(message: string): never {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

const accountId = process.env["CLOUDFLARE_ACCOUNT_ID"] ?? "";
const token = process.env["CLOUDFLARE_API_TOKEN"] ?? "";
if (accountId === "" || token === "")
  fail(
    "Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN (a token that may use Workers AI) in your shell first.",
  );
const only = option("only");
const parts = new Set<RealPart>(
  only === null || only === ""
    ? REAL_PARTS
    : only
        .split(",")
        .filter((part): part is RealPart => (REAL_PARTS as readonly string[]).includes(part)),
);
const limitText = option("limit");
const limit = limitText === null ? null : Number.parseInt(limitText, 10);
if (limit !== null && !(limit > 0)) fail("--limit takes a whole number above 0.");
const synthetic = option("synthetic") !== null;
const data = join(ROOT, "data", "eval", ...(synthetic ? ["synthetic"] : []));
const fitPersonas = filesIn(join(data, "fit"), "personas.json")[0] ?? null;
const now = new Date().toISOString();

const results = await runRealEvaluation(
  restBinding({ accountId, token, fetch: (input, init) => fetch(input, init) }),
  {
    triage: filesIn(join(data, "triage"), ".jsonl"),
    drafting: filesIn(join(data, "drafting"), ".jsonl"),
    fit: { personas: fitPersonas, companies: filesIn(join(data, "fit"), ".jsonl") },
    angles: filesIn(join(data, "angles"), ".jsonl"),
    suggestions: filesIn(join(data, "accounts"), ".jsonl"),
  },
  {
    model: process.env["EVAL_MODEL"] ?? WORKERS_AI_SMALL,
    parts,
    limit,
    arrivedOn: now.slice(0, DATE_LENGTH),
    synthetic,
    ranAt: now,
  },
);
process.stdout.write(`${reportText(results)}\n`);
if (option("json") !== null) process.stdout.write(`${JSON.stringify(results, null, 2)}\n`);
