/** Where everyone stands, as the API answers it (CR-204). Fake people. */
import type { Schemas } from "@ce/client";
import { API, json, readyRoutes, type Routes } from "./fake-api.ts";

export const PEOPLE = `GET ${API}/v1/places`;
export const PLACE_COUNTS = `GET ${API}/v1/places/counts`;

const ULID = "01JD000000000000000000000";
export const contactId = (last: number) => `ct_${ULID}${String(last)}`;

export function person(change: Partial<Schemas.PersonPlace> = {}): Schemas.PersonPlace {
  return {
    id: contactId(1),
    contactId: change.id ?? contactId(1),
    name: "Priya Raman",
    title: "Head of Finance",
    email: "priya@copperleafdigital.example",
    companyId: `co_${ULID}1`,
    companyName: "Copperleaf Digital",
    stage: "in_review",
    reason: "ready",
    detail: null,
    nextAt: null,
    timeZone: null,
    enrollmentId: null,
    sequenceId: null,
    campaignId: null,
    campaignName: null,
    taskId: null,
    needsALook: false,
    ...change,
  };
}

export function placeCounts(
  people: Partial<Schemas.PlaceCounts["people"]> = {},
  companies: Partial<Schemas.PlaceCounts["companies"]> = {},
): Schemas.PlaceCounts {
  return {
    people: {
      not_started: 0,
      researching: 0,
      writing: 0,
      in_review: 0,
      queued: 0,
      in_sequence: 0,
      paused: 0,
      replied: 0,
      finished: 0,
      stopped: 0,
      left_out: 0,
      ...people,
    },
    companies: {
      not_started: 0,
      researching: 0,
      needs_look: 0,
      fits: 0,
      not_a_fit: 0,
      failed: 0,
      do_not_contact: 0,
      ...companies,
    },
  };
}

export function peopleRoutes(
  items: readonly Schemas.PersonPlace[],
  counts: Schemas.PlaceCounts = placeCounts({ in_review: 1 }),
  extra: Routes = {},
): Routes {
  return {
    ...readyRoutes(),
    [PEOPLE]: () => json(200, { items, next: null, nextCursor: null }),
    [PLACE_COUNTS]: () => json(200, counts),
    ...extra,
  };
}
