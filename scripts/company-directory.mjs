#!/usr/bin/env node
// @ts-check
/**
 * `node scripts/company-directory.mjs` (CR-195): makes the company list that
 * Find companies searches, from the newest release of Overture Maps' open
 * places, with industries and sizes from People Data Labs' free list when it
 * is given (CR-198), and with `--bucket` puts it in that R2 bucket. `--help` explains the
 * flags; docs/self-hosting/company-list.md walks through it.
 *
 * It needs the `duckdb` command line program. Uploading uses Wrangler with
 * CLOUDFLARE_API_TOKEN from your shell, which is never printed or written.
 */
import { DIRECTORY_PREFIX, MANIFEST_KEY } from "@ce/core/company-directory";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import {
  appendFileSync,
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { companiesQuery } from "./company-directory/merge.mjs";
import {
  ATTRIBUTION,
  newestRelease,
  placeFiles,
  trimQuery,
} from "./company-directory/overture.mjs";
import { packDirectory } from "./company-directory/pack.mjs";
import {
  ATTRIBUTION as SIZES_ATTRIBUTION,
  checkHeader,
  countriesQuery,
  countryCode,
  readQuery,
} from "./company-directory/peopledatalabs.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

const HELP = `Makes the company list that Find companies searches.

  node scripts/company-directory.mjs [flags]

  --bucket <name>      Upload to this R2 bucket (the one bound as BLOBS)
  --local              Upload to Wrangler's local storage instead, for pnpm dev
  --countries US,GB    Only these countries (two-letter codes); all without it
  --folder <path>      Where to work; default ./.company-directory
  --files <path>       Use places files already in this folder; download nothing
  --release <name>     A release other than the newest
  --sizes <file>       People Data Labs' free company list, as CSV, which you
                       download yourself: adds industries and company sizes
  --help               This text

Without --bucket it only writes the files, so you can look at them first.
Run it again after a stop: finished downloads are kept until the end.
`;

/** @param {string} line */
const say = (line) => process.stdout.write(`${line}\n`);

/** @param {string} sql */
function duckdb(sql) {
  const child = spawn("duckdb", ["-batch", "-noheader", "-list", "-bail", "-c", sql], {
    stdio: ["ignore", "pipe", "inherit"],
    env: { ...process.env, AI_AGENT: "" },
  });
  const done = new Promise((yes, no) => {
    child.on("error", no);
    child.on("close", (code) =>
      code === 0 ? yes(undefined) : no(new Error(`duckdb stopped with code ${String(code)}`)),
    );
  });
  return { output: child.stdout, done };
}

/** @param {string} sql */
async function run(sql) {
  const { output, done } = duckdb(sql);
  output.resume();
  await done;
}

/** The first line of a file. @param {string} path */
async function firstLine(path) {
  const file = createReadStream(path);
  for await (const line of createInterface({ input: file, crlfDelay: Infinity })) {
    file.destroy();
    return line;
  }
  return "";
}

/** Reads People Data Labs' file into `to`. @param {string} from @param {string} to */
async function readSizes(from, to) {
  checkHeader(await firstLine(from));
  say("Reading industries and company sizes");
  const { output, done } = duckdb(countriesQuery(from));
  /** @type {string[]} */
  const names = [];
  for await (const name of createInterface({ input: output })) if (name !== "") names.push(name);
  await done;
  const unknown = names.filter((name) => countryCode(name) === undefined);
  if (unknown.length === names.length) throw new Error("the --sizes file names no known country");
  if (unknown.length > 0) say(`Left out, as countries not known: ${unknown.join(", ")}`);
  await run(readQuery(from, to, names));
}

/** @param {string} url @param {string} to */
async function download(url, to) {
  const response = await fetch(url);
  if (!response.ok || response.body === null)
    throw new Error(`download failed with ${String(response.status)}: ${url}`);
  await pipeline(Readable.fromWeb(/** @type {any} */ (response.body)), createWriteStream(to));
}

/** @param {string} path @param {string} key @param {{ bucket: string, local: boolean }} to */
async function put(path, key, { bucket, local }) {
  const where = local ? ["--local", "--env", "dev"] : ["--remote"];
  const args = ["--filter", "@ce/api", "exec", "wrangler", "r2", "object", "put"];
  const child = spawn("pnpm", [...args, `${bucket}/${key}`, "--file", path, ...where], {
    cwd: ROOT,
    stdio: ["ignore", "ignore", "inherit"],
  });
  const [code] = await once(child, "close");
  if (code !== 0) throw new Error(`Wrangler could not upload ${key}`);
}

async function main() {
  const { values } = parseArgs({
    options: {
      bucket: { type: "string" },
      local: { type: "boolean", default: false },
      countries: { type: "string", default: "" },
      folder: { type: "string", default: ".company-directory" },
      files: { type: "string" },
      release: { type: "string" },
      sizes: { type: "string" },
      help: { type: "boolean", default: false },
    },
  });
  if (values.help) {
    process.stdout.write(HELP);
    return;
  }
  const countries = values.countries
    .split(",")
    .map((code) => code.trim().toUpperCase())
    .filter((code) => code !== "");
  if (countries.some((code) => !/^[A-Z]{2}$/.test(code)))
    throw new Error("--countries takes two-letter codes, such as US,GB");
  if (spawnSync("duckdb", ["--version"]).status !== 0)
    throw new Error("the duckdb command line program is needed: https://duckdb.org/install");

  const sizes = values.sizes === undefined ? null : resolve(values.sizes);
  if (sizes !== null && !existsSync(sizes)) throw new Error(`there is no file ${sizes}`);

  const places = values.release ?? (await newestRelease(fetch));
  // The files of a release in use never change, so a list with sizes has another name.
  const release = sizes === null ? places : `${places}-sizes`;
  if (!/^[\w.-]+$/.test(places)) throw new Error("--release is not a release's name");
  const folder = resolve(values.folder);
  const trimmed = join(folder, `trimmed-${places}-${countries.join("-") || "all"}`);
  const out = join(folder, "out");
  mkdirSync(trimmed, { recursive: true });
  rmSync(out, { recursive: true, force: true });
  mkdirSync(join(out, release), { recursive: true });

  // First, so that a wrong file is told before the long download.
  const sized = sizes === null ? null : join(folder, "sizes.parquet");
  if (sizes !== null && sized !== null) await readSizes(sizes, sized);

  const given = values.files === undefined ? null : resolve(values.files);
  const files =
    given === null
      ? await placeFiles(fetch, places)
      : readdirSync(given)
          .filter((name) => name.endsWith(".parquet"))
          .map((name) => join(given, name));
  if (files.length === 0) throw new Error("there are no .parquet files in --files");
  for (const [at, file] of files.entries()) {
    const kept = join(trimmed, `${String(at)}.parquet`);
    if (existsSync(kept)) continue;
    say(`Reading places, file ${String(at + 1)} of ${String(files.length)}`);
    const whole = join(folder, "download.parquet");
    if (given === null) await download(file, whole);
    // Under another name until it is whole, so a run that stopped is not mistaken for a finished one.
    const part = join(folder, "part.parquet");
    await run(trimQuery(given === null ? whole : file, part, countries));
    renameSync(part, kept);
    rmSync(whole, { force: true });
  }

  say("Sorting and packing the companies");
  const { output, done } = duckdb(companiesQuery(join(trimmed, "*.parquet"), { sized, countries }));
  const [manifest] = await Promise.all([
    packDirectory(createInterface({ input: output, crlfDelay: Infinity }), {
      release,
      attribution: sized === null ? ATTRIBUTION : `${ATTRIBUTION}; ${SIZES_ATTRIBUTION}`,
      append: (name, data) => appendFileSync(join(out, release, name), data),
    }),
    done,
  ]);
  writeFileSync(join(out, "current.json"), JSON.stringify(manifest));
  const total = manifest.countries.reduce((sum, { companies }) => sum + companies, 0);
  say(
    `${total.toLocaleString("en")} companies in ${String(manifest.countries.length)} countries: ${out}`,
  );

  if (values.bucket === undefined) {
    say("Nothing was uploaded. Name your bucket with --bucket to upload.");
    return;
  }
  const to = { bucket: values.bucket, local: values.local };
  const names = readdirSync(join(out, release));
  for (const [at, name] of names.entries()) {
    say(`Uploading ${name}, ${String(at + 1)} of ${String(names.length)}`);
    await put(join(out, release, name), `${DIRECTORY_PREFIX}${release}/${name}`, to);
  }
  await put(join(out, "current.json"), MANIFEST_KEY, to);
  rmSync(trimmed, { recursive: true, force: true });
  if (sized !== null) rmSync(sized, { force: true });
  say("Done. Find companies uses the new list now.");
}

try {
  await main();
} catch (error) {
  process.stderr.write(
    `company-directory: ${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 1;
}
