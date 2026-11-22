/**
 * A fake Cloudflare for SaaS API (`https://api.cloudflare.com/client/v4`)
 * with only what tracking domains use: `GET /zones/{id}`, `GET
 * /zones/{id}/custom_hostnames/fallback_origin`, and `POST`, `GET` and
 * `DELETE` of `/zones/{id}/custom_hostnames[/{id}]`. It answers Cloudflare's
 * envelope (`success`, `errors`, `result`), accepts only the tokens it was
 * given, refuses a hostname the zone already has (1406), and refuses every
 * other host. A new hostname is `pending` with its certificate
 * `pending_validation`, until a test moves it on. Fake values only.
 */
import type { Fetcher } from "../../domains/dns/doh.ts";
import { CLOUDFLARE_API } from "../cloudflare/client.ts";

export interface FakeZone {
  id: string;
  name: string;
  fallbackOrigin: string | null;
}

export interface FakeHostname {
  id: string;
  zoneId: string;
  hostname: string;
  status: string;
  ssl: string;
}

export interface FakeSaas {
  tokens: Set<string>;
  zones: FakeZone[];
  hostnames: FakeHostname[];
  /** The next answers are 500. */
  down: boolean;
  /** Every request, as `METHOD path`. */
  calls: string[];
  fetch: Fetcher;
  /** Sets the hostname's status and certificate status, as Cloudflare would. */
  set(hostname: string, status: string, ssl: string): void;
  /** The CNAME is seen and the certificate issued. */
  activate(hostname: string): void;
  reset(): void;
}

function envelope(result: unknown, status = 200): Response {
  return Response.json({ success: status < 400, errors: [], messages: [], result }, { status });
}

function refused(status: number, code: number): Response {
  return Response.json(
    { success: false, errors: [{ code, message: "refused" }], messages: [], result: null },
    { status },
  );
}

function shapeOf(record: FakeHostname) {
  return {
    id: record.id,
    hostname: record.hostname,
    status: record.status,
    ssl: { status: record.ssl, method: "http", type: "dv" },
  };
}

export function createFakeSaas(base = CLOUDFLARE_API): FakeSaas {
  let next = 0;
  const fake: FakeSaas = {
    tokens: new Set(),
    zones: [],
    hostnames: [],
    down: false,
    calls: [],
    fetch: (input, init) => Promise.resolve(answer(input, init)),
    set(hostname, status, ssl) {
      for (const record of fake.hostnames)
        if (record.hostname === hostname) Object.assign(record, { status, ssl });
    },
    activate(hostname) {
      fake.set(hostname, "active", "active");
    },
    reset() {
      fake.tokens.clear();
      fake.zones.length = 0;
      fake.hostnames.length = 0;
      fake.down = false;
      fake.calls.length = 0;
    },
  };

  function answer(url: string, init?: RequestInit): Response {
    if (!url.startsWith(`${base}/`)) throw new TypeError(`the fake refuses ${new URL(url).host}`);
    const method = init?.method ?? "GET";
    const path = url.slice(base.length);
    fake.calls.push(`${method} ${path}`);
    if (fake.down) return envelope(null, 500);
    const token = new Headers(init?.headers).get("authorization")?.replace(/^Bearer /, "");
    if (token === undefined || !fake.tokens.has(token)) return refused(403, 9109);
    const match = /^\/zones\/([^/]+)(\/custom_hostnames(?:\/([^/]+))?)?$/.exec(path);
    const zone = fake.zones.find((each) => each.id === match?.[1]);
    if (match === null || zone === undefined) return refused(404, 7003);
    const [, , collection, id] = match;
    if (collection === undefined) return envelope({ id: zone.id, name: zone.name });
    if (id === "fallback_origin")
      return zone.fallbackOrigin === null
        ? refused(404, 1551)
        : envelope({ origin: zone.fallbackOrigin, status: "active" });
    if (id === undefined && method === "POST") {
      const body = JSON.parse(typeof init?.body === "string" ? init.body : "{}") as {
        hostname: string;
      };
      if (fake.hostnames.some((each) => each.hostname === body.hostname)) return refused(409, 1406);
      next += 1;
      const record = {
        id: `ch-${String(next)}`,
        zoneId: zone.id,
        hostname: body.hostname,
        status: "pending",
        ssl: "pending_validation",
      };
      fake.hostnames.push(record);
      return envelope(shapeOf(record), 201);
    }
    const index = fake.hostnames.findIndex((each) => each.id === id && each.zoneId === zone.id);
    const record = fake.hostnames[index];
    if (record === undefined) return refused(404, 1436);
    if (method === "DELETE") {
      fake.hostnames.splice(index, 1);
      return envelope({ id: record.id });
    }
    return envelope(shapeOf(record));
  }

  return fake;
}
