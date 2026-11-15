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

  const bb = await listen(buildbase.app.fetch, options.buildbasePort, hostname);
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
