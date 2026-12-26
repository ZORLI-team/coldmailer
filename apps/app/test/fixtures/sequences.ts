/** The sequence screens' answers in jsdom: the demo's sequence at version 2, its enrolments and mailboxes. */
import { MS_PER_DAY } from "@ce/core/time";
import { API, json, readyRoutes, type Routes } from "./fake-api.ts";

export const SEQUENCE_ID = "seq_01JD0000000000000000000001";
export const SEQUENCE = `GET ${API}/v1/sequences/${SEQUENCE_ID}`;
export const VERSION_1 = `GET ${API}/v1/sequences/${SEQUENCE_ID}?version=1`;
export const SAVE = `PUT ${API}/v1/sequences/${SEQUENCE_ID}`;
export const ENROLMENTS = `GET ${API}/v1/sequences/${SEQUENCE_ID}/enrollments`;
export const ENROL = `POST ${API}/v1/sequences/${SEQUENCE_ID}/enrollments`;
export const LIST = `GET ${API}/v1/sequences`;
export const CREATE = `POST ${API}/v1/sequences`;
export const MAILBOXES = `GET ${API}/v1/mailboxes`;
export const WINDOW = `GET ${API}/v1/settings/send_window`;
export const SAVE_WINDOW = `PUT ${API}/v1/settings/send_window`;
export const MAILBOX_ID = "mbx_01JD0000000000000000000001";

const NOW = Date.UTC(2026, 10, 16);

export const STEPS_V2 = [
  {
    position: 1,
    delayDays: 0,
    subject: "Reminders for {{company}}",
    body: "Hi {{first_name}},\n\n{{ai:opener}} InvoiceBot can take reminders off the list. {{ai:proof_point?}}",
  },
  { position: 2, delayDays: 3, subject: null, body: "Hi {{first_name}}, one more thing." },
  { position: 3, delayDays: 4, subject: null, body: "Hi {{first_name}}, this is my last email." },
];

export function sequence(overrides: Record<string, unknown> = {}) {
  return {
    id: SEQUENCE_ID,
    name: "Agency finance leads",
    version: 2,
    stepsVersion: 2,
    steps: STEPS_V2,
    createdAt: NOW - 10 * MS_PER_DAY,
    updatedAt: NOW - MS_PER_DAY,
    ...overrides,
  };
}

export function enrolment(overrides: Record<string, unknown> = {}) {
  return {
    id: "enr_01JD0000000000000000000001",
    sequenceId: SEQUENCE_ID,
    sequenceVersion: 2,
    mailboxId: MAILBOX_ID,
    email: "tom@harborandpine.example",
    name: "Tom Becker",
    timeZone: "America/Chicago",
    status: "active",
    pauseReason: null,
    resumeAt: null,
    stopReason: null,
    stepsSent: 1,
    lastSentAt: NOW - 2 * MS_PER_DAY,
    createdAt: NOW - 2 * MS_PER_DAY,
    endedAt: null,
    needsALook: false,
    heldBy: null,
    nextAt: NOW + 30 * 365 * MS_PER_DAY,
    ...overrides,
  };
}

export const ENROLMENT_ITEMS = [
  enrolment(),
  enrolment({
    id: "enr_01JD0000000000000000000002",
    email: "priya@copperleafdigital.example",
    name: "Priya Raman",
    status: "stopped",
    stopReason: "replied",
    stepsSent: 2,
    endedAt: NOW - MS_PER_DAY,
  }),
  enrolment({
    id: "enr_01JD0000000000000000000003",
    email: "lena@lumenworks.example",
    name: "Lena Fischer",
    status: "paused",
    pauseReason: "out_of_office",
    resumeAt: Date.UTC(2026, 10, 23),
  }),
  enrolment({
    id: "enr_01JD0000000000000000000004",
    email: "rhea@bluekettle.example",
    name: "Rhea Kapoor",
    sequenceVersion: 1,
    status: "completed",
    stepsSent: 2,
  }),
];

export function windowSetting(version = 0) {
  return {
    setting: {
      section: "send_window",
      scope: "workspace",
      layer: "workspace",
      value: { days: ["mon", "tue", "wed", "thu", "fri"], start: "08:00", end: "17:30" },
      source: version === 0 ? "default" : "workspace",
      version,
      updatedAt: null,
      updatedBy: null,
      limits: [],
    },
  };
}

export function sequenceRoutes(extra: Routes = {}): Routes {
  return {
    ...readyRoutes(),
    [LIST]: () =>
      json(200, {
        items: [{ id: SEQUENCE_ID, name: "Agency finance leads", version: 2, updatedAt: NOW }],
        next: null,
        nextCursor: null,
      }),
    [SEQUENCE]: () => json(200, sequence()),
    [ENROLMENTS]: () => json(200, { items: ENROLMENT_ITEMS, next: null, nextCursor: null }),
    [MAILBOXES]: () =>
      json(200, {
        items: [
          {
            id: MAILBOX_ID,
            address: "founder@example.com",
            displayName: "Fran Founder",
            provider: "smtp",
            providerAppId: null,
            visibility: "shared",
            mine: true,
            status: "connected",
            connectedAt: 1,
          },
        ],
      }),
    [WINDOW]: () => json(200, windowSetting()),
    ...extra,
  };
}
