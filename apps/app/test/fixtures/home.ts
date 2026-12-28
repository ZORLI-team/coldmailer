/** Home's answers in jsdom (T-092): what a workspace has, step by step. Fake values only. */
import { campaignSummary } from "./campaigns.ts";
import { API, json, readyRoutes, type Routes } from "./fake-api.ts";

export const HOME = {
  agents: `GET ${API}/v1/task-agents`,
  mailboxes: `GET ${API}/v1/mailboxes`,
  domains: `GET ${API}/v1/domains`,
  offers: `GET ${API}/v1/offers`,
  personas: `GET ${API}/v1/personas`,
  sequences: `GET ${API}/v1/sequences`,
  companies: `GET ${API}/v1/companies`,
  campaigns: `GET ${API}/v1/campaigns`,
  connection: `GET ${API}/v1/mcp/connection`,
  access: `GET ${API}/v1/auth/access`,
  calibration: `GET ${API}/v1/personas/per_1/calibration`,
} as const;

/** The first persona's calibration (CR-126): `rated` of two sample companies marked. */
export function calibration(rated: number | null) {
  const company = (id: string) => ({
    companyId: id,
    name: id,
    domain: `${id}.example`,
    research: "completed",
    brief: null,
    fit: null,
    mark: null,
  });
  return {
    personaId: "per_1",
    personaVersion: 1,
    calibration:
      rated === null
        ? null
        : { personaVersion: 1, startedAt: 1, rated, sample: [company("co_1"), company("co_2")] },
    proposals: [],
  };
}

export const MCP_ENDPOINT = `${API}/mcp`;

export function mailbox(overrides: Record<string, unknown> = {}) {
  return {
    id: "mbx_01JD0000000000000000000001",
    address: "sam@brightside.example",
    displayName: "Sam",
    provider: "google",
    providerAppId: null,
    visibility: "personal",
    mine: true,
    status: "connected",
    connectedAt: 1,
    ...overrides,
  };
}

export function sendingDomain(overrides: Record<string, unknown> = {}) {
  return {
    id: "dom_01JD0000000000000000000001",
    domain: "brightside.example",
    status: "passing",
    dkimSelector: "google",
    checkedAt: 1,
    failingSince: null,
    main: false,
    sendsPaused: false,
    mailboxes: { addresses: ["sam@brightside.example"], max: 3 },
    delivery: {
      windowDays: 30,
      sent: 0,
      bounced: 0,
      refused: 0,
      softBounced: 0,
      complained: 0,
    },
    blocklists: [],
    records: [],
    ...overrides,
  };
}

const empty = { items: [], next: null, nextCursor: null };

/** Whether an agent ever asked for work, and how many tasks wait while none runs (CR-186). */
export const taskAgents = (
  connected: boolean,
  waiting = 0,
  lastScheduledAt: number | null = null,
) => ({
  items: [],
  pauses: { workspace: false, types: [], people: [] },
  connected,
  waiting,
  lastScheduledAt,
});

/** A new workspace: nothing set up, agent sign-in ready. */
export function emptyWorkspace(extra: Routes = {}): Routes {
  return {
    ...readyRoutes(),
    [HOME.agents]: () => json(200, taskAgents(false)),
    [HOME.mailboxes]: () => json(200, { items: [] }),
    [HOME.domains]: () =>
      json(200, {
        items: [],
        suggestions: [],
        mainDomain: null,
        cloudflare: { connected: false },
      }),
    [HOME.offers]: () => json(200, empty),
    [HOME.personas]: () => json(200, empty),
    [HOME.sequences]: () => json(200, empty),
    [HOME.companies]: () => json(200, empty),
    [HOME.campaigns]: () => json(200, empty),
    [HOME.connection]: () => json(200, { endpoint: MCP_ENDPOINT, ready: true, problem: null }),
    ...extra,
  };
}

/** Every step done, one campaign sending. */
export function readyWorkspace(extra: Routes = {}): Routes {
  return emptyWorkspace({
    [HOME.agents]: () => json(200, taskAgents(true, 0, Date.now())),
    [HOME.mailboxes]: () => json(200, { items: [mailbox()] }),
    [HOME.domains]: () =>
      json(200, {
        items: [sendingDomain()],
        suggestions: [],
        mainDomain: "brightside.example",
        cloudflare: { connected: false },
      }),
    [HOME.offers]: () =>
      json(200, {
        items: [{ id: "ofr_1", name: "InvoiceBot", version: 1 }],
        next: null,
        nextCursor: null,
      }),
    [HOME.personas]: () =>
      json(200, {
        items: [{ id: "per_1", name: "Agency finance lead", version: 1 }],
        next: null,
        nextCursor: null,
      }),
    [HOME.sequences]: () =>
      json(200, {
        items: [{ id: "seq_1", name: "Three steps", version: 1 }],
        next: null,
        nextCursor: null,
      }),
    [HOME.companies]: () =>
      json(200, {
        items: [{ id: "co_1", name: "Northwind", domain: "northwind.example" }],
        next: null,
        nextCursor: null,
      }),
    [HOME.calibration]: () => json(200, calibration(2)),
    [HOME.campaigns]: () => json(200, { items: [campaignSummary()], next: null, nextCursor: null }),
    ...extra,
  });
}
