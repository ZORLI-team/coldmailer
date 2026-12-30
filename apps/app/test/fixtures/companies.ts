/** The company screens' answers in jsdom: the demo's agencies, and an import of a messy CSV. */
import { API, json, readyRoutes, type Routes } from "./fake-api.ts";

export const LIST = `GET ${API}/v1/companies`;
export const PREVIEW = `POST ${API}/v1/imports/preview`;
export const RUN = `POST ${API}/v1/imports`;
export const NEXT_CURSOR = "co_01JD0000000000000000000002";
export const NEXT = `GET ${API}/v1/companies?cursor=${NEXT_CURSOR}`;
export const COMPANY_ID = "co_01JD0000000000000000000001";
export const ONE = `GET ${API}/v1/companies/${COMPANY_ID}`;
const NOW = Date.UTC(2026, 10, 16);

export function company(overrides: Record<string, unknown> = {}) {
  return {
    id: "co_01JD0000000000000000000001",
    name: "Copperleaf Digital",
    domain: "copperleafdigital.example",
    employees: 40,
    industry: null,
    location: null,
    status: "new",
    place: { stage: "not_started", reason: null },
    source: "csv",
    importId: "cor_01JD0000000000000000000001",
    addedBy: "u1",
    addedAt: NOW,
    people: 3,
    peopleNotSaved: [],
    signals: [],
    ownSignals: [],
    ...overrides,
  };
}

export const CSV = [
  "Company,Website,Email,Time zone",
  "Copperleaf Digital,copperleafdigital.example,priya@copperleafdigital.example,Europe/London",
  "Lumen Works,not a domain,lena@lumenworks.example,",
].join("\n");

export function preview(overrides: Record<string, unknown> = {}) {
  return {
    columns: [
      { index: 0, header: "Company", samples: ["Copperleaf Digital", "Lumen Works"] },
      { index: 1, header: "Website", samples: ["copperleafdigital.example", "not a domain"] },
      { index: 2, header: "Email", samples: ["priya@copperleafdigital.example"] },
      { index: 3, header: "Time zone", samples: ["Europe/London"] },
    ],
    mapping: { company_name: 0, domain: 1, email: 2, time_zone: 3 },
    attributes: {},
    rows: 2,
    companies: 1,
    contacts: 1,
    skipped: [{ row: 2, part: "company", reason: "invalid_domain" }],
    skippedCount: 1,
    ...overrides,
  };
}

export function importResult(overrides: Record<string, unknown> = {}) {
  return {
    id: "cor_01JD0000000000000000000009",
    source: "csv",
    fileName: "agencies.csv",
    mapping: { company_name: "Company", domain: "Website" },
    rows: 2,
    companiesAdded: 1,
    contactsAdded: 1,
    skipped: [{ row: 2, part: "company", reason: "invalid_domain" }],
    skippedCount: 1,
    status: "done",
    rowsDone: 2,
    failureCode: null,
    importedBy: "u1",
    importedAt: NOW,
    ...overrides,
  };
}

export function companyRoutes(extra: Routes = {}): Routes {
  return {
    ...readyRoutes(),
    [LIST]: () => json(200, { items: [company()], next: null, nextCursor: null }),
    [ONE]: () =>
      json(200, {
        ...company(),
        location: "London",
        people: [
          {
            id: "ct_01JD0000000000000000000001",
            email: "priya@copperleafdigital.example",
            name: "Priya Raman",
            firstName: "Priya",
            title: "Head of Finance",
            timeZone: "Europe/London",
            status: "new",
            foundOn: null,
            sharedAddress: null,
          },
          {
            id: "ct_01JD0000000000000000000002",
            email: null,
            name: "James Holt",
            firstName: "James",
            title: null,
            timeZone: null,
            status: "new",
            foundOn: "https://copperleafdigital.example/team",
            sharedAddress: "info@copperleafdigital.example",
          },
        ],
        siteSignals: [],
        ownSignals: [],
        meeting: null,
      }),
    [PREVIEW]: () => json(200, preview()),
    [RUN]: () => json(201, importResult()),
    ...extra,
  };
}
