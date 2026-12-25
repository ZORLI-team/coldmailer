/**
 * The whole product on this machine for the browser checks: the fake
 * BuildBase from @ce/testing (seeded with the demo people), the API Worker
 * under `wrangler dev` with a fresh local D1, and the built app served by
 * the App Worker under `wrangler dev` (static assets in SPA mode). Every
 * value is fake and made per run; nothing outside localhost is reached.
 *
 * Decision D-024: the API gets only MASTER_KEY. Its address and the app's
 * are derived from the requests, and the setup code is read from the API's
 * own log output, as a person reads it from the Worker's logs. The App
 * Worker still gets API_BASE_URL, its optional override, because on
 * localhost the two Workers differ by port, not by name.
 */
import { serve } from "@hono/node-server";
import { createFakeBuildBase, seedDemo, type FakeBuildBase } from "@ce/testing";
import { withCors } from "@ce/testing/serve";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { randomBytes, randomInt } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const APP_DIR = fileURLToPath(new URL("..", import.meta.url));
const API_DIR = fileURLToPath(new URL("../../api", import.meta.url));
// A cold `wrangler dev` on a busy CI runner can take well over a minute to bind.
const READY_TIMEOUT_MS = 180_000;
/** How much of a Worker's output a startup failure shows. */
const OUTPUT_TAIL_CHARACTERS = 4000;
const POLL_MS = 250;
/** Wrangler prints its whole table again for each migration, which passes Node's 1 MB. */
export const OUTPUT_MAX_BYTES = 64 * 1024 * 1024;

export interface Stack {
  appOrigin: string;
  apiOrigin: string;
  buildbase: FakeBuildBase;
  /** The API's local state folder (`--persist-to`), for `pnpm seed:demo --persist-to`. */
  statePath: string;
  /** The fake MASTER_KEY made for this run, which signs unsubscribe links (T-029). */
  masterKey: string;
  /** The setup code the API wrote to its logs; waits until it has. */
  setupCode: () => Promise<string>;
  /** Everything the API has written so far. */
  apiOutput: () => string;
  close: () => Promise<void>;
}

/** Below the ports a system gives to outgoing connections (from 32768 on Linux, 49152 on macOS). */
const PORTS_FROM = 20_000;
const PORTS_TO = 32_000;
const handedOut = new Set<number>();

function isFree(port: number): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", (error: NodeJS.ErrnoException) => {
      if (error.code === "EADDRINUSE") resolve(false);
      else reject(error);
    });
    server.listen(port, "localhost", () => {
      server.close(() => {
        resolve(true);
      });
    });
  });
}

/**
 * A port nothing listens on. The Workers take theirs only after the build and
 * the migrations, so it must not be one that a connection opened meanwhile
 * could be given ("Address already in use").
 */
async function freePort(): Promise<number> {
  for (;;) {
    const port = randomInt(PORTS_FROM, PORTS_TO);
    if (handedOut.has(port) || !(await isFree(port))) continue;
    handedOut.add(port);
    return port;
  }
}

function run(command: string, args: string[], cwd: string): void {
  const env = { ...process.env, NODE_ENV: "production", WRANGLER_SEND_METRICS: "false" };
  const result = spawnSync(command, args, {
    cwd,
    encoding: "utf8",
    env,
    maxBuffer: OUTPUT_MAX_BYTES,
  });
  if (result.status !== 0)
    throw new Error(`${command} ${args.join(" ")} failed:\n${result.stdout}${result.stderr}`);
}

function start(args: string[], cwd: string): ChildProcess {
  return spawn("pnpm", ["exec", "wrangler", ...args], {
    cwd,
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, WRANGLER_SEND_METRICS: "false", NO_COLOR: "1" },
  });
}

/** Waits until `url` answers; fails at once when its Worker has exited. */
async function waitFor(url: string, child: ChildProcess): Promise<void> {
  const deadline = Date.now() + READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (child.exitCode !== null)
      throw new Error(`the Worker for ${url} exited with code ${String(child.exitCode)}`);
    try {
      const response = await fetch(url);
      if (response.status < 500 || response.status === 503) return;
    } catch {
      // Not listening yet.
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
  throw new Error(`${url} did not answer within ${READY_TIMEOUT_MS} ms`);
}

function stop(child: ChildProcess): Promise<void> {
  return new Promise((resolve) => {
    if (child.exitCode !== null) {
      resolve();
      return;
    }
    child.once("exit", () => {
      resolve();
    });
    child.kill("SIGTERM");
  });
}

/** Builds the app and starts the fake BuildBase, the API and the App Worker. */
export async function startStack(): Promise<Stack> {
  const [buildbasePort, apiPort, appPort] = [await freePort(), await freePort(), await freePort()];
  const appOrigin = `http://localhost:${appPort}`;
  const apiOrigin = `http://localhost:${apiPort}`;
  const buildbase = createFakeBuildBase({ baseUrl: `http://127.0.0.1:${buildbasePort}` });
  seedDemo(buildbase);
  const fakeServer = serve({
    fetch: withCors(buildbase.app.fetch),
    port: buildbasePort,
    hostname: "127.0.0.1",
  });

  const state = mkdtempSync(join(tmpdir(), "ce-app-e2e-"));
  const masterKey = randomBytes(32).toString("base64");
  run("pnpm", ["exec", "vite", "build", "--logLevel", "error"], APP_DIR);
  const persist = ["--persist-to", state];
  run(
    "pnpm",
    ["exec", "wrangler", "d1", "migrations", "apply", "DB", "--local", "--env", "dev", ...persist],
    API_DIR,
  );
  const api = start(
    [
      "dev",
      "--env",
      "dev",
      "--port",
      String(apiPort),
      "--ip",
      "localhost",
      "--inspector-port",
      String(await freePort()),
      ...persist,
      "--var",
      `MASTER_KEY:${masterKey}`,
    ],
    API_DIR,
  );
  let output = "";
  api.stdout?.on("data", (chunk: Buffer) => {
    output += chunk.toString();
  });
  api.stderr?.on("data", (chunk: Buffer) => {
    output += chunk.toString();
  });
  const app = start(
    [
      "dev",
      "--env",
      "dev",
      "--port",
      String(appPort),
      "--ip",
      "localhost",
      "--inspector-port",
      String(await freePort()),
      "--persist-to",
      join(state, "app"),
      "--var",
      `API_BASE_URL:${apiOrigin}`,
    ],
    APP_DIR,
  );
  let appOutput = "";
  app.stdout?.on("data", (chunk: Buffer) => {
    appOutput += chunk.toString();
  });
  app.stderr?.on("data", (chunk: Buffer) => {
    appOutput += chunk.toString();
  });
  try {
    await Promise.all([
      waitFor(`${apiOrigin}/health`, api),
      waitFor(`${appOrigin}/config.json`, app),
    ]);
  } catch (error) {
    // Nothing is left running for the next attempt, and the failure says why.
    await Promise.all([stop(api), stop(app)]);
    fakeServer.close();
    rmSync(state, { recursive: true, force: true });
    // The run's fake key is still a key: it never reaches a log.
    const tail = (text: string) =>
      text.replaceAll(masterKey, "[MASTER_KEY]").slice(-OUTPUT_TAIL_CHARACTERS);
    throw new Error(
      `${error instanceof Error ? error.message : String(error)}\nAPI output:\n${tail(output)}\nApp output:\n${tail(appOutput)}`,
      { cause: error },
    );
  }

  return {
    appOrigin,
    apiOrigin,
    buildbase,
    statePath: state,
    masterKey,
    apiOutput: () => output,
    setupCode: async () => {
      const deadline = Date.now() + READY_TIMEOUT_MS;
      for (;;) {
        const found = /"setupCode":"([0-9A-Z-]+)"/.exec(output);
        if (found?.[1] !== undefined) return found[1];
        if (Date.now() > deadline) throw new Error("the API wrote no setup code");
        await new Promise((resolve) => setTimeout(resolve, POLL_MS));
      }
    },
    close: async () => {
      await Promise.all([stop(api), stop(app)]);
      fakeServer.close();
      rmSync(state, { recursive: true, force: true });
    },
  };
}
