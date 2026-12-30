/** The persona screens' answers in jsdom: the demo's "Agency finance lead" at version 3, shared. */
import { MS_PER_DAY } from "@ce/core/time";
import { API, json, readyRoutes, type Routes } from "./fake-api.ts";

export const PERSONA_ID = "prs_01JD0000000000000000000001";
export const OFFER_ID = "ofr_01JD0000000000000000000001";
export const PERSONA = `GET ${API}/v1/personas/${PERSONA_ID}`;
export const VERSION_1 = `GET ${API}/v1/personas/${PERSONA_ID}?version=1`;
export const SAVE = `PUT ${API}/v1/personas/${PERSONA_ID}`;
export const LIST = `GET ${API}/v1/personas`;
export const CREATE = `POST ${API}/v1/personas`;
export const SHARE = `PUT ${API}/v1/resources/persona/${PERSONA_ID}/scope`;
export const OFFERS = `GET ${API}/v1/offers`;
/** The persona agent's conversations (T-045): about the demo persona, and about a new one. */
export const AGENT = `GET ${API}/v1/personas/${PERSONA_ID}/agent`;
export const AGENT_NEW = `GET ${API}/v1/personas/new/agent`;
export const TELL = `POST ${API}/v1/personas/${PERSONA_ID}/agent/messages`;
export const TELL_NEW = `POST ${API}/v1/personas/new/agent/messages`;
export const RESET = `DELETE ${API}/v1/personas/${PERSONA_ID}/agent`;
/** The persona's calibration (T-052): none yet, and nothing suggested, by default. */
export const CALIBRATION = `GET ${API}/v1/personas/${PERSONA_ID}/calibration`;
export const EMPTY_CONVERSATION = { messages: [], draft: null };
/** Research beyond calibration (CR-121): nothing waiting and no request yet, by default. */
export const RESEARCH = `GET ${API}/v1/personas/${PERSONA_ID}/research`;
export const RESEARCH_START = `POST ${API}/v1/personas/${PERSONA_ID}/research`;
export const RESEARCH_STOP = `POST ${API}/v1/personas/${PERSONA_ID}/research/stop`;

export function personaResearch(overrides: Record<string, unknown> = {}) {
  return {
    personaId: PERSONA_ID,
    personaVersion: 3,
    waiting: 0,
    waitingMore: false,
    perRequest: 100,
    batch: null,
    ...overrides,
  };
}

const NOW = Date.UTC(2026, 10, 16);

export function persona(overrides: Record<string, unknown> = {}) {
  return {
    id: PERSONA_ID,
    version: 3,
    contentVersion: 3,
    name: "Agency finance lead",
    offer: { id: OFFER_ID, name: "InvoiceBot" },
    titles: {
      values: ["Head of Finance", "Finance Manager", "Operations Director", "Founder"],
      why: "In agencies this size, billing sits with finance or operations, or the founder.",
    },
    seniority: { values: ["founder", "head"], why: "Someone who owns billing can say yes." },
    companies: {
      industries: ["Marketing agencies", "Design studios"],
      employeesMin: 20,
      employeesMax: 200,
      locations: ["US", "UK", "India"],
      why: "Monthly retainers mean many small invoices and no collections team.",
    },
    signals: { values: ["Hiring for billing"], why: "A billing hire means reminders are manual." },
    keywords: { values: ["monthly retainer"], why: null },
    negatives: { values: [], why: null },
    pains: { values: ["Chasing late invoices by hand"], why: null },
    disqualifiers: { values: ["Fewer than 10 staff"], why: "You asked to skip small teams." },
    mustHaves: { values: ["Bills clients every month"], why: null },
    untitled: false,
    research: { pages: ["Careers page"], maxPages: 8, fitThreshold: 60, why: null },
    siteSignals: { required: [], excluded: [], boosted: [], why: null },
    scope: "shared",
    mine: true,
    savedBy: "u1",
    savedAt: NOW - MS_PER_DAY,
    createdAt: NOW - 3 * MS_PER_DAY,
    ...overrides,
  };
}

export function summary(overrides: Record<string, unknown> = {}) {
  return {
    id: PERSONA_ID,
    name: "Agency finance lead",
    version: 3,
    offer: { id: OFFER_ID, name: "InvoiceBot" },
    scope: "shared",
    mine: true,
    updatedAt: NOW,
    ...overrides,
  };
}

export function personaRoutes(extra: Routes = {}): Routes {
  return {
    ...readyRoutes(),
    [LIST]: () => json(200, { items: [summary()], next: null, nextCursor: null }),
    [PERSONA]: () => json(200, persona()),
    [VERSION_1]: () =>
      json(
        200,
        persona({
          contentVersion: 1,
          titles: { values: ["Head of Finance", "Finance Manager"], why: null },
          disqualifiers: { values: [], why: null },
          mustHaves: { values: [], why: null },
          untitled: false,
        }),
      ),
    [OFFERS]: () =>
      json(200, {
        items: [
          { id: OFFER_ID, name: "InvoiceBot", version: 2, usedForDrafts: true, updatedAt: NOW },
        ],
        next: null,
        nextCursor: null,
      }),
    [AGENT]: () => json(200, EMPTY_CONVERSATION),
    [AGENT_NEW]: () => json(200, EMPTY_CONVERSATION),
    [CALIBRATION]: () =>
      json(200, { personaId: PERSONA_ID, personaVersion: 3, calibration: null, proposals: [] }),
    [RESEARCH]: () => json(200, personaResearch()),
    ...extra,
  };
}

export const NEW_PEOPLE = `GET ${API}/v1/personas/${PERSONA_ID}/new-people`;
export const FIRST_EMAILS = `POST ${API}/v1/personas/${PERSONA_ID}/new-people/first-emails`;

/** People added after their company's research (CR-175). */
export function newPeople(items: Record<string, unknown>[] = [], more = false) {
  return { personaId: PERSONA_ID, items, more };
}
