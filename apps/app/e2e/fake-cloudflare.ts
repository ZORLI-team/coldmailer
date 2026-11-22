/**
 * A fake Cloudflare for SaaS API on localhost for the browser checks and
 * screenshots of Settings: tracking domains (T-057): the zone, its fallback
 * origin and its custom hostnames, in Cloudflare's envelope, with one fake
 * token. The stack's API is pointed at it through the instance's
 * `tracking_domains` setting (its `apiUrl`, written to the stack's local D1
 * as `wrangler d1 execute` does), so no real Cloudflare API is called.
 * Fake values only.
 */
import { spawnSync } from "node:child_process";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import type { Stack } from "./stack.ts";

const API_DIR = fileURLToPath(new URL("../../api", import.meta.url));

export const FAKE_ZONE = {
  id: "0f0e0d0c0b0a09080706050403020100",
  name: "coldmailer.example",
  fallbackOrigin: "track.coldmailer.example",
};
export const FAKE_SAAS_TOKEN = "fake-saas-token-e2e-4b7e";

interface Hostname {
  id: string;
  hostname: string;
  status: string;
  ssl: string;
}

export interface FakeCloudflare {
  /** The API address to save as the instance's `apiUrl`. */
  apiUrl: string;
  hostnames: Hostname[];
  /** The CNAME is seen and the certificate issued. */
  activate(hostname: string): void;
  close(): Promise<void>;
}

/** Answers in Cloudflare's envelope; true, so a handler can `return send(...)`. */
function send(response: ServerResponse, status: number, result: unknown, code?: number): true {
  response.statusCode = status;
  response.setHeader("content-type", "application/json");
  response.end(
    JSON.stringify({
      success: status < 400,
      errors: code === undefined ? [] : [{ code, message: "refused" }],
      messages: [],
      result,
    }),
  );
  return true;
}

async function bodyOf(request: IncomingMessage): Promise<{ hostname?: string }> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}") as { hostname?: string };
}

export async function startFakeCloudflare(): Promise<FakeCloudflare> {
  const hostnames: Hostname[] = [];
  const shape = (each: Hostname) => ({
    id: each.id,
    hostname: each.hostname,
    status: each.status,
    ssl: { status: each.ssl },
  });
  const server = createServer((request, response) => {
    void (async () => {
      const path = (request.url ?? "/").replace(/^\/client\/v4/, "");
      if (request.headers.authorization !== `Bearer ${FAKE_SAAS_TOKEN}`)
        return send(response, 403, null, 9109);
      const zone = `/zones/${FAKE_ZONE.id}`;
      if (path === zone) return send(response, 200, { id: FAKE_ZONE.id, name: FAKE_ZONE.name });
      if (path === `${zone}/custom_hostnames/fallback_origin`)
        return send(response, 200, { origin: FAKE_ZONE.fallbackOrigin, status: "active" });
      if (path === `${zone}/custom_hostnames` && request.method === "POST") {
        const { hostname = "" } = await bodyOf(request);
        const created = {
          id: `ch-${String(hostnames.length + 1)}`,
          hostname,
          status: "pending",
          ssl: "pending_validation",
        };
        hostnames.push(created);
        return send(response, 201, shape(created));
      }
      const id = path.slice(`${zone}/custom_hostnames/`.length);
      const index = hostnames.findIndex((each) => each.id === id);
      const found = hostnames[index];
      if (!path.startsWith(`${zone}/custom_hostnames/`) || found === undefined)
        return send(response, 404, null, 1436);
      if (request.method === "DELETE") hostnames.splice(index, 1);
      return send(response, 200, shape(found));
    })();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    apiUrl: `http://127.0.0.1:${String(port)}/client/v4`,
    hostnames,
    activate(hostname) {
      for (const each of hostnames)
        if (each.hostname === hostname) Object.assign(each, { status: "active", ssl: "active" });
    },
    close: () =>
      new Promise((resolve) => {
        server.close(() => {
          resolve();
        });
      }),
  };
}

/** Points the stack's API at `cloudflare` through the instance's `tracking_domains` setting. */
export function useFakeCloudflare(
  stack: Pick<Stack, "statePath">,
  cloudflare: Pick<FakeCloudflare, "apiUrl">,
): void {
  const value = JSON.stringify({
    zoneId: null,
    zoneName: null,
    cnameTarget: null,
    apiUrl: cloudflare.apiUrl,
  }).replace(/'/g, "''");
  const now = String(Date.now());
  const sql =
    "insert into settings (workspace_id, created_at, updated_at, section, version, value, updated_by) " +
    `values (null, ${now}, ${now}, 'tracking_domains', 1, '${value}', 'e2e')`;
  const run = spawnSync(
    "pnpm",
    ["exec", "wrangler", "d1", "execute", "DB", "--local", "--env", "dev"].concat([
      "--persist-to",
      stack.statePath,
      "--command",
      sql,
    ]),
    { cwd: API_DIR, encoding: "utf8", env: { ...process.env, WRANGLER_SEND_METRICS: "false" } },
  );
  if (run.status !== 0)
    throw new Error(`setting the fake Cloudflare API failed:\n${run.stdout}${run.stderr}`);
}
