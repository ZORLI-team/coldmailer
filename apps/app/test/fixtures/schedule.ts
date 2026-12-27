/** Everyone's emails over time as the API answers them (CR-206), for the Schedule screen's tests. */
import type { Schemas } from "@ce/client";
import { API, json, readyRoutes, type Routes } from "./fake-api.ts";

export const SCHEDULE = `GET ${API}/v1/send-queue/schedule`;

export function scheduledPerson(
  change: Partial<Schemas.ScheduledPerson> = {},
): Schemas.ScheduledPerson {
  return {
    enrollmentId: "enr_1",
    campaignId: "cmp_1",
    campaignName: "Studios in Texas",
    sequenceId: "seq_1",
    name: "Tom Becker",
    email: "tom@copperleaf.example",
    timeZone: "UTC",
    emails: [],
    ...change,
  };
}

export const scheduleRoutes = (
  items: readonly Schemas.ScheduledPerson[],
  change: Partial<Schemas.SendSchedule> = {},
): Routes => ({
  ...readyRoutes(),
  [SCHEDULE]: () => json(200, { items, paused: false, complete: true, ...change }),
});
