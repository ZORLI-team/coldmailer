/**
 * A fake HubSpot CRM API for tests: companies, contacts and deals in memory,
 * the search, create, association and association-list calls the adapter
 * makes, for the one private app token it knows. It answers 409 when a
 * contact's email is taken, as HubSpot does, and fails the next calls the
 * way a test asks. Every other host is refused, so nothing reaches HubSpot;
 * the token is made up.
 */

export const FAKE_HUBSPOT_TOKEN = "pat-na1-fake0000-0000-0000-0000-000000000000";
export const HUBSPOT_HOST = "api.hubapi.com";

type ObjectType = "companies" | "contacts" | "deals";
const TYPES: readonly ObjectType[] = ["companies", "contacts", "deals"];

export interface FakeHubSpotRecord {
  readonly id: string;
  readonly properties: Record<string, string>;
}

/** How the next calls fail, as HubSpot would. */
export type FakeHubSpotFailure =
  "unauthorized" | "forbidden" | "rate_limited" | "unavailable" | "rejected" | "garbled";

export interface FakeHubSpot {
  readonly records: Record<ObjectType, FakeHubSpotRecord[]>;
  /** Links, as `<type>:<id>` to `<type>:<id>`, both ways. */
  readonly links: Set<string>;
  /** Every call, as `METHOD /path`, in order (any host). */
  readonly requested: string[];
  /** The body of every call that had one, in order. */
  readonly bodies: Record<string, unknown>[];
  /** The next calls' failures, in order. */
  readonly failures: FakeHubSpotFailure[];
  /** Answer the next create of a contact with 409 after storing it, as a lost race would. */
  raceNextContact: boolean;
  /** Throw on every request, as a network failure would. */
  offline: boolean;
  /** While on, records created through the API stay out of searches, as HubSpot's lagging index does. */
  searchLags: boolean;
  /** Adds a record; answers its id. */
  add(type: ObjectType, properties: Record<string, string>): string;
  /** The ids linked to `<type>:<id>` of the other type. */
  linked(type: ObjectType, id: string, other: ObjectType): string[];
  readonly fetch: typeof fetch;
}

const STATUS: Readonly<Record<Exclude<FakeHubSpotFailure, "garbled">, number>> = {
  unauthorized: 401,
  forbidden: 403,
  rate_limited: 429,
  unavailable: 503,
  rejected: 400,
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

interface Filter {
  propertyName: string;
  operator: string;
  value?: string;
  values?: string[];
}

function matches(record: FakeHubSpotRecord, filter: Filter): boolean {
  const value = record.properties[filter.propertyName];
  if (filter.operator === "EQ") return value === filter.value;
  if (filter.operator === "IN") return value !== undefined && (filter.values ?? []).includes(value);
  return false;
}

const typeOf = (value: string | undefined): ObjectType | null =>
  TYPES.find((type) => type === value) ?? null;

export function createFakeHubSpot(): FakeHubSpot {
  let next = 100;
  const unindexed = new Set<string>();
  const key = (type: ObjectType, id: string) => `${type}:${id}`;
  const link = (a: string, b: string) => {
    fake.links.add(`${a}>${b}`);
    fake.links.add(`${b}>${a}`);
  };

  function search(type: ObjectType, body: Record<string, unknown>): Response {
    const groups = (body.filterGroups as { filters: Filter[] }[] | undefined) ?? [];
    const found = fake.records[type].filter(
      (record) =>
        !(fake.searchLags && unindexed.has(record.id)) &&
        groups.every((group) => group.filters.every((filter) => matches(record, filter))),
    );
    const limit = typeof body.limit === "number" ? body.limit : 10;
    const start = typeof body.after === "string" ? Number(body.after) : 0;
    const page = found.slice(start, start + limit);
    const after = start + limit < found.length ? String(start + limit) : null;
    return json({
      total: found.length,
      results: page.map((record) => ({ id: record.id, properties: { ...record.properties } })),
      ...(after === null ? {} : { paging: { next: { after } } }),
    });
  }

  function create(type: ObjectType, body: Record<string, unknown>): Response {
    const properties = (body.properties as Record<string, string> | undefined) ?? {};
    if (type === "contacts") {
      const taken = fake.records.contacts.some(
        (each) => each.properties.email === properties.email,
      );
      if (taken) return json({ message: "Contact already exists." }, 409);
    }
    const id = fake.add(type, properties);
    if (fake.searchLags) unindexed.add(id);
    const associations = (body.associations as { to: { id: string } }[] | undefined) ?? [];
    for (const association of associations) {
      const other = fake.records.companies.some((each) => each.id === association.to.id)
        ? "companies"
        : "contacts";
      link(key(type, id), key(other, association.to.id));
    }
    if (type === "contacts" && fake.raceNextContact) {
      fake.raceNextContact = false;
      return json({ message: "Contact already exists." }, 409);
    }
    return json({ id, properties }, 201);
  }

  async function answer(request: Request, path: string[]): Promise<Response> {
    const body: Record<string, unknown> =
      request.method === "GET" || request.method === "PUT"
        ? {}
        : await request.json<Record<string, unknown>>();
    if (request.method !== "GET" && request.method !== "PUT") fake.bodies.push(body);
    const [crm, version, objects, rawType, idOrSearch, assoc, rest1, rest2, rest3] = path;
    const type = typeOf(rawType);
    if (crm !== "crm" || objects !== "objects" || type === null)
      return json({ message: "Not found" }, 404);
    if (version === "v3" && request.method === "POST" && idOrSearch === "search")
      return search(type, body);
    if (version === "v3" && request.method === "POST" && idOrSearch === undefined)
      return create(type, body);
    if (
      version === "v3" &&
      request.method === "GET" &&
      idOrSearch !== undefined &&
      assoc === undefined
    ) {
      const record = fake.records[type].find((each) => each.id === idOrSearch);
      return record === undefined
        ? json({ message: "Not found" }, 404)
        : json({ id: record.id, properties: { ...record.properties } });
    }
    if (version === "v4" && idOrSearch !== undefined && assoc === "associations") {
      if (request.method === "GET" && typeOf(rest1) !== null && rest2 === undefined) {
        const other = typeOf(rest1) ?? "deals";
        return json({
          results: fake.linked(type, idOrSearch, other).map((id) => ({
            toObjectId: Number(id),
            associationTypes: [],
          })),
        });
      }
      const other = typeOf(rest2);
      if (
        request.method === "PUT" &&
        rest1 === "default" &&
        other !== null &&
        rest3 !== undefined
      ) {
        link(key(type, idOrSearch), key(other, rest3));
        return json({ status: "COMPLETE" });
      }
    }
    return json({ message: "Not found" }, 404);
  }

  const fake: FakeHubSpot = {
    records: { companies: [], contacts: [], deals: [] },
    links: new Set(),
    requested: [],
    bodies: [],
    failures: [],
    raceNextContact: false,
    offline: false,
    searchLags: false,
    add(type, properties) {
      const id = String(next++);
      fake.records[type].push({ id, properties: { ...properties } });
      return id;
    },
    linked(type, id, other) {
      const prefix = `${key(type, id)}>${other}:`;
      return [...fake.links]
        .filter((each) => each.startsWith(prefix))
        .map((each) => each.slice(prefix.length));
    },
    fetch: async (input: string | URL | Request, init?: RequestInit) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      fake.requested.push(`${request.method} ${url.pathname}`);
      if (fake.offline) throw new TypeError("network down");
      if (url.hostname !== HUBSPOT_HOST)
        throw new TypeError(`The fake HubSpot does not answer ${url.hostname}.`);
      if (request.headers.get("authorization") !== `Bearer ${FAKE_HUBSPOT_TOKEN}`)
        return json({ category: "INVALID_AUTHENTICATION" }, STATUS.unauthorized);
      const failure = fake.failures.shift();
      if (failure === "garbled") return new Response("<html>oops</html>", { status: 200 });
      if (failure !== undefined) return json({ category: failure }, STATUS[failure]);
      return await answer(request, url.pathname.split("/").filter(Boolean));
    },
  };
  return fake;
}
