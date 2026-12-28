/**
 * A fake DNS-over-HTTPS resolver on localhost for the browser checks and
 * screenshots of the sending domains screen (T-028): it answers the JSON
 * format of Cloudflare's resolver from an in-memory zone, and the stack's
 * API is pointed at it through the instance's `dns_resolver` setting
 * (written to the stack's local D1 as `wrangler d1 execute` does), so no
 * real resolver is asked. Fake names only.
 */
import { spawnSync } from "node:child_process";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import type { Stack } from "./stack.ts";

const API_DIR = fileURLToPath(new URL("../../api", import.meta.url));
const TYPES = { A: 1, MX: 15, TXT: 16 } as const;
type RecordType = keyof typeof TYPES;

export interface FakeDns {
  url: string;
  set(name: string, type: RecordType, records: readonly string[]): void;
  close(): Promise<void>;
}

export async function startFakeDns(): Promise<FakeDns> {
  const zone = new Map<string, string[]>();
  const server: Server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    const name = (url.searchParams.get("name") ?? "").toLowerCase();
    const type = url.searchParams.get("type") as RecordType;
    const records = zone.get(`${name} ${type}`) ?? [];
    const known = [...zone.keys()].some((key) => key.startsWith(`${name} `));
    response.setHeader("content-type", "application/dns-json");
    response.end(
      JSON.stringify({
        Status: records.length > 0 || known ? 0 : 3,
        Answer: records.map((data) => ({
          name: `${name}.`,
          type: TYPES[type],
          data: type === "TXT" ? `"${data}"` : data,
        })),
      }),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${String(port)}/dns-query`,
    set(name, type, records) {
      zone.set(`${name.toLowerCase()} ${type}`, [...records]);
    },
    close: () =>
      new Promise((resolve) => {
        server.close(() => {
          resolve();
        });
      }),
  };
}

/** Points the stack's API at `dns` through the instance's `dns_resolver` setting. */
export function useFakeResolver(stack: Pick<Stack, "statePath">, dns: Pick<FakeDns, "url">): void {
  const value = JSON.stringify({ url: dns.url }).replace(/'/g, "''");
  const now = String(Date.now());
  const sql =
    "insert into settings (workspace_id, created_at, updated_at, section, version, value, updated_by) " +
    `values (null, ${now}, ${now}, 'dns_resolver', 1, '${value}', 'e2e')`;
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
    throw new Error(`setting the fake resolver failed:\n${run.stdout}${run.stderr}`);
}

/** A domain set up as Google Workspace asks: MX, SPF, DKIM (selector `google`) and DMARC. */
export function passingDomain(dns: FakeDns, domain: string): void {
  dns.set("test.dbl.nordspam.com", "A", ["127.0.0.2"]);
  dns.set(domain, "MX", ["1 smtp.google.com."]);
  dns.set(domain, "TXT", ["v=spf1 include:_spf.google.com ~all"]);
  dns.set(`google._domainkey.${domain}`, "TXT", ["v=DKIM1; k=rsa; p=MIIBIjANfake"]);
  dns.set(`_dmarc.${domain}`, "TXT", ["v=DMARC1; p=none"]);
}
