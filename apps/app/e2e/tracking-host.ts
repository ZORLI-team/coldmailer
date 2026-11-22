/**
 * A tracking host in the browser (F-045, T-060): Cloudflare for SaaS sends a
 * customer's hostname to the API Worker with that hostname as Host, so a
 * page opened at `http://<hostname>/…` is answered here by the stack's API
 * Worker with `Host: <hostname>` (no DNS, nothing leaves this machine). Also
 * the unsubscribe link a cold email from the hostname's workspace carries
 * on it, signed with the stack's fake MASTER_KEY.
 */
import { spawnSync } from "node:child_process";
import { request as httpRequest } from "node:http";
import { fileURLToPath } from "node:url";
import type { Page, Route } from "playwright";
import type { Stack } from "./stack.ts";
import { unsubscribeLink } from "./unsubscribe-link.ts";

const API_DIR = fileURLToPath(new URL("../../api", import.meta.url));
const HOSTNAME_PATTERN = /^[a-z0-9.-]+$/;
const FORWARDED = ["content-type", "user-agent", "accept"];

/** The workspace a tracking hostname belongs to, from the stack's local D1. */
export function workspaceOfHostname(stack: Pick<Stack, "statePath">, hostname: string): string {
  if (!HOSTNAME_PATTERN.test(hostname)) throw new Error("not a hostname");
  const run = spawnSync(
    "pnpm",
    ["exec", "wrangler", "d1", "execute", "DB", "--local", "--env", "dev", "--json"].concat([
      "--persist-to",
      stack.statePath,
      "--command",
      `select domain_workspace_id as id from tracking_hostnames where hostname = '${hostname}'`,
    ]),
    { cwd: API_DIR, encoding: "utf8", env: { ...process.env, WRANGLER_SEND_METRICS: "false" } },
  );
  if (run.status !== 0) throw new Error(`reading the hostname failed:\n${run.stdout}${run.stderr}`);
  const [result] = JSON.parse(run.stdout) as { results: { id: string }[] }[];
  const id = result?.results[0]?.id;
  if (id === undefined) throw new Error(`no tracking hostname ${hostname}`);
  return id;
}

/** A signed unsubscribe link on `hostname` for `address`, as a cold email from its workspace carries. */
export async function trackingHostUnsubscribeLink(
  stack: Pick<Stack, "apiOrigin" | "masterKey" | "statePath">,
  hostname: string,
  address: string,
  workspaceId = workspaceOfHostname(stack, hostname),
): Promise<string> {
  const link = new URL(await unsubscribeLink(stack, workspaceId, address));
  return `http://${hostname}${link.pathname}`;
}

/** A request to the stack's API Worker as if it reached `host`. */
export function requestAs(
  stack: Pick<Stack, "apiOrigin">,
  host: string,
  path: string,
  init: { method?: string; headers?: Record<string, string>; body?: Buffer | null } = {},
): Promise<{ status: number; headers: Record<string, string>; body: Buffer }> {
  const api = new URL(stack.apiOrigin);
  return new Promise((resolve, reject) => {
    const outgoing = httpRequest(
      {
        hostname: api.hostname,
        port: api.port,
        path,
        method: init.method ?? "GET",
        headers: { ...init.headers, host },
      },
      (response) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("end", () => {
          const headers: Record<string, string> = {};
          for (const [name, value] of Object.entries(response.headers))
            if (typeof value === "string") headers[name] = value;
          resolve({ status: response.statusCode ?? 0, headers, body: Buffer.concat(chunks) });
        });
      },
    );
    outgoing.on("error", reject);
    outgoing.end(init.body ?? undefined);
  });
}

/** Answers every request the page makes to `http://<hostname>/…` from the API Worker, as that host. */
export async function serveTrackingHost(
  page: Page,
  stack: Pick<Stack, "apiOrigin">,
  hostname: string,
): Promise<void> {
  await page.route(`http://${hostname}/**`, async (route: Route) => {
    const request = route.request();
    const url = new URL(request.url());
    const headers: Record<string, string> = {};
    for (const name of FORWARDED) {
      const value = await request.headerValue(name);
      if (value !== null) headers[name] = value;
    }
    const answer = await requestAs(stack, hostname, `${url.pathname}${url.search}`, {
      method: request.method(),
      headers,
      body: request.postDataBuffer(),
    });
    await route.fulfill({ status: answer.status, headers: answer.headers, body: answer.body });
  });
}
