/**
 * The whole product on this machine for the browser checks: the fake
 * BuildBase from @ce/testing (seeded with the demo people), the API Worker
 * under `wrangler dev` with a fresh local D1, and the built app served by
 * the App Worker under `wrangler dev` (static assets in SPA mode). Every
 * value is fake and made per run; nothing outside localhost is reached.
 */
import { serve } from "@hono/node-server";
import { createFakeBuildBase, seedDemo, type FakeBuildBase } from "@ce/testing";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const APP_DIR = fileURLToPath(new URL("..", import.meta.url));
const API_DIR = fileURLToPath(new URL("../../api", import.meta.url));
const READY_TIMEOUT_MS = 90_000;
const POLL_MS = 250;

export interface Stack {
  appOrigin: string;
  apiOrigin: string;
  buildbase: FakeBuildBase;
  setupToken: string;
  close: () => Promise<void>;
}

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as AddressInfo;
      server.close(() => {
        resolve(port);
      });
    });
  });
}

/** The fake answers the browser across origins, as BuildBase does for registered apps. */
function withCors(fetch: (request: Request) => Response | Promise<Response>) {
  return async (request: Request): Promise<Response> => {
    const origin = request.headers.get("Origin");
    const headers = new Headers({
      "Access-Control-Allow-Origin": origin ?? "*",
      "Access-Control-Allow-Credentials": "true",
      "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
      "Access-Control-Allow-Headers":
        request.headers.get("Access-Control-Request-Headers") ?? "content-type, x-session-id",
      Vary: "Origin",
    });
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    const response = await fetch(request);
    const answered = new Response(response.body, response);
    headers.forEach((value, name) => {
      answered.headers.set(name, value);
    });
    return answered;
  };
}

function run(command: string, args: string[], cwd: string): void {
  const env = { ...process.env, NODE_ENV: "production", WRANGLER_SEND_METRICS: "false" };
  const result = spawnSync(command, args, { cwd, encoding: "utf8", env });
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

async function waitFor(url: string): Promise<void> {
  const deadline = Date.now() + READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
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
  const setupToken = randomBytes(24).toString("base64url");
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
      `API_BASE_URL:${apiOrigin}`,
      "--var",
      `APP_ORIGINS:${appOrigin}`,
      "--var",
      `SETUP_TOKEN:${setupToken}`,
      "--var",
      `MASTER_KEY:${masterKey}`,
    ],
    API_DIR,
  );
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
  await Promise.all([waitFor(`${apiOrigin}/health`), waitFor(`${appOrigin}/config.json`)]);

  return {
    appOrigin,
    apiOrigin,
    buildbase,
    setupToken,
    close: async () => {
      await Promise.all([stop(api), stop(app)]);
      fakeServer.close();
      rmSync(state, { recursive: true, force: true });
    },
  };
}
