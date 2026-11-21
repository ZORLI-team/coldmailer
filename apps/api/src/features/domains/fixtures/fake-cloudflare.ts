/**
 * A fake Cloudflare API (`https://api.cloudflare.com/client/v4`) with only
 * what DNS writes use: `GET /zones`, `GET` and `POST
 * /zones/{id}/dns_records`. It answers Cloudflare's envelope (`success`,
 * `errors`, `result`), accepts only the tokens it was given, and passes each
 * created TXT record to `onCreate` (the fake resolver's zone). Fake values only.
 */
export interface FakeCloudflare {
  /** Tokens it accepts. */
  tokens: Set<string>;
  zones: { id: string; name: string }[];
  /** Records it holds; `content` as sent (TXT quoted). */
  records: { zoneId: string; type: string; name: string; content: string }[];
  /** The next answers are 500. */
  down: boolean;
  calls: string[];
  handle(url: URL, init?: RequestInit): Promise<Response>;
  reset(): void;
}

const API = "/client/v4";

function envelope(result: unknown, status = 200): Response {
  return Response.json({ success: status < 400, errors: [], messages: [], result }, { status });
}

function refused(status: number, code: number): Response {
  return Response.json(
    { success: false, errors: [{ code, message: "refused" }], messages: [], result: null },
    { status },
  );
}

export function createFakeCloudflare(
  onCreate: (name: string, value: string) => void,
): FakeCloudflare {
  const fake: FakeCloudflare = {
    tokens: new Set(),
    zones: [],
    records: [],
    down: false,
    calls: [],
    handle(url, init) {
      return Promise.resolve(answer(url, init));
    },
    reset() {
      fake.tokens.clear();
      fake.zones.length = 0;
      fake.records.length = 0;
      fake.down = false;
      fake.calls.length = 0;
    },
  };

  function answer(url: URL, init?: RequestInit): Response {
    const method = init?.method ?? "GET";
    const path = url.pathname.slice(API.length);
    fake.calls.push(`${method} ${path}${url.search}`);
    if (fake.down) return envelope(null, 500);
    const token = new Headers(init?.headers).get("authorization")?.replace(/^Bearer /, "");
    if (token === undefined || !fake.tokens.has(token)) return refused(403, 9109);
    if (method === "GET" && path === "/zones") {
      const name = url.searchParams.get("name");
      return envelope(fake.zones.filter((zone) => name === null || zone.name === name));
    }
    const match = /^\/zones\/([^/]+)\/dns_records$/.exec(path);
    const zoneId = match?.[1];
    if (zoneId === undefined || !fake.zones.some((zone) => zone.id === zoneId))
      return refused(404, 7003);
    if (method === "GET")
      return envelope(
        fake.records
          .filter(
            (record) =>
              record.zoneId === zoneId &&
              record.type === url.searchParams.get("type") &&
              record.name === url.searchParams.get("name"),
          )
          .map((record, index) => ({ id: `rec${String(index)}`, content: record.content })),
      );
    const body = JSON.parse(typeof init?.body === "string" ? init.body : "{}") as {
      type: string;
      name: string;
      content: string;
    };
    fake.records.push({ zoneId, type: body.type, name: body.name, content: body.content });
    onCreate(body.name, body.content.replace(/^"(.*)"$/, "$1"));
    return envelope({ id: `rec${String(fake.records.length)}`, ...body });
  }

  return fake;
}
