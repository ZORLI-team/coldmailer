import { serve } from "@hono/node-server";
import type { AddressInfo } from "node:net";
import type { FakeBuildBase } from "../buildbase/index.ts";
import { createFakeBuildBase } from "../buildbase/index.ts";
import type { Clock } from "../clock/index.ts";
import type { FakeModelServer } from "../models/index.ts";
import { createFakeModelServer } from "../models/index.ts";

export interface ServeFakesOptions {
  /** 0 picks a free port. */
  buildbasePort: number;
  modelsPort: number;
  hostname?: string;
  clock?: Clock;
  /** Called with the fake BuildBase before it serves, to seed people and workspaces. */
  seed?: (buildbase: FakeBuildBase) => void;
  /**
   * Answer browsers on any origin, with credentials, as BuildBase does for a
   * registered app, so the app's BuildBase SDK works under `pnpm dev`
   * (CR-032, T-077). Default true.
   */
  cors?: boolean;
}

export interface ServedFakes {
  buildbase: FakeBuildBase;
  models: FakeModelServer;
  urls: { buildbase: string; models: string };
  close(): Promise<void>;
}

type Server = ReturnType<typeof serve>;

/** Serves the fake BuildBase and the fake model server on local ports (Node only). */
export async function serveFakes(options: ServeFakesOptions): Promise<ServedFakes> {
  const hostname = options.hostname ?? "127.0.0.1";
  const buildbase = createFakeBuildBase(options.clock ? { clock: options.clock } : {});
  const models = createFakeModelServer(options.clock ? { clock: options.clock } : {});
  options.seed?.(buildbase);

  const answer = options.cors === false ? buildbase.app.fetch : withCors(buildbase.app.fetch);
  const bb = await listen(answer, options.buildbasePort, hostname);
  const md = await listen(models.app.fetch, options.modelsPort, hostname);
  const urls = { buildbase: bb.url, models: md.url };
  buildbase.setBaseUrl(urls.buildbase);

  return {
    buildbase,
    models,
    urls,
    close: async () => {
      await Promise.all([stop(bb.server), stop(md.server)]);
    },
  };
}

type Handler = (request: Request) => Response | Promise<Response>;

const NO_CONTENT = 204;

/**
 * Wraps a fake so browsers on any origin may call it with credentials: a
 * preflight is answered at once, and every answer names the caller's origin.
 * For local fakes only; nothing real is behind them.
 */
export function withCors(fetch: Handler): Handler {
  return async (request) => {
    const origin = request.headers.get("Origin");
    const headers = new Headers({
      "Access-Control-Allow-Origin": origin ?? "*",
      "Access-Control-Allow-Credentials": "true",
      "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
      "Access-Control-Allow-Headers":
        request.headers.get("Access-Control-Request-Headers") ?? "content-type, x-session-id",
      Vary: "Origin",
    });
    if (request.method === "OPTIONS" && origin !== null)
      return new Response(null, { status: NO_CONTENT, headers });
    const response = await fetch(request);
    const answered = new Response(response.body, response);
    headers.forEach((value, name) => {
      answered.headers.set(name, value);
    });
    return answered;
  };
}

async function listen(
  fetch: (request: Request) => Response | Promise<Response>,
  port: number,
  hostname: string,
): Promise<{ server: Server; url: string }> {
  return new Promise((resolve, reject) => {
    const server = serve({ fetch, port, hostname }, (info: AddressInfo) => {
      resolve({ server, url: `http://${hostname}:${info.port}` });
    });
    server.once("error", reject);
  });
}

function stop(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) reject(error);
      else resolve();
    });
  });
}
