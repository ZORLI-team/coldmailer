/** The campaign screens' answers in jsdom: the demo's campaign, its enrolments, the do-not-contact list. */
import { MS_PER_DAY } from "@ce/core/time";
import { API, json, type Routes } from "./fake-api.ts";
import { NEW_PEOPLE, newPeople, PERSONA_ID, personaResearch, RESEARCH } from "./personas.ts";
import { enrolment, MAILBOX_ID, SEQUENCE_ID, sequenceRoutes } from "./sequences.ts";

export const CAMPAIGN_ID = "cmp_01JD0000000000000000000001";
export const CAMPAIGNS = `GET ${API}/v1/campaigns`;
export const CREATE_CAMPAIGN = `POST ${API}/v1/campaigns`;
export const CAMPAIGN = `GET ${API}/v1/campaigns/${CAMPAIGN_ID}`;
export const UPDATE_CAMPAIGN = `PUT ${API}/v1/campaigns/${CAMPAIGN_ID}`;
export const LAUNCH = `POST ${API}/v1/campaigns/${CAMPAIGN_ID}/launch`;
export const PAUSE = `POST ${API}/v1/campaigns/${CAMPAIGN_ID}/pause`;
export const RESUME = `POST ${API}/v1/campaigns/${CAMPAIGN_ID}/resume`;
export const ARCHIVE = `POST ${API}/v1/campaigns/${CAMPAIGN_ID}/archive`;
export const CAMPAIGN_ENROLMENTS = `GET ${API}/v1/campaigns/${CAMPAIGN_ID}/enrollments`;
export const CONTACT_COUNTS = `${CAMPAIGN_ENROLMENTS}/counts`;
export const DNC = `GET ${API}/v1/campaigns/do-not-contact`;
export const DNC_IMPORT = `POST ${API}/v1/campaigns/do-not-contact/import`;
export const PERSONAS = `GET ${API}/v1/personas`;
export const OFFERS = `GET ${API}/v1/offers`;

export const NOW = Date.UTC(2026, 10, 17);

export const FOOTER = {
  postalAddress: "[Your postal address]",
  optOutLine: "If this isn't relevant, reply 'stop' and I won't write again.",
};

export function campaignSummary(overrides: Record<string, unknown> = {}) {
  return {
    id: CAMPAIGN_ID,
    name: "Agency finance leads",
    status: "active",
    offer: { id: "ofr_01JD0000000000000000000001", name: "InvoiceBot" },
    persona: { id: PERSONA_ID, name: "Agency finance lead", version: 3 },
    sequence: { id: SEQUENCE_ID, name: "Agency finance leads", version: 2 },
    launchedAt: NOW - 2 * MS_PER_DAY,
    pausedAt: null,
    archivedAt: null,
    endsOn: null,
    ended: false,
    createdAt: NOW - 3 * MS_PER_DAY,
    updatedAt: NOW - 2 * MS_PER_DAY,
    ...overrides,
  };
}

export function campaign(overrides: Record<string, unknown> = {}) {
  return {
    ...campaignSummary(),
    mailboxIds: [MAILBOX_ID],
    subjects: ["{{ai:subject}}", "Payment reminders at {{company}}"],
    footer: FOOTER,
    checks: [
      { key: "pool", mailboxId: null, ok: true, problem: null, slots: [] },
      { key: "mailbox", mailboxId: MAILBOX_ID, ok: true, problem: null, slots: [] },
      { key: "footer", mailboxId: null, ok: true, problem: null, slots: [] },
      { key: "sequence", mailboxId: null, ok: true, problem: null, slots: [] },
    ],
    ready: true,
    ...overrides,
  };
}

export function campaignRoutes(extra: Routes = {}): Routes {
  return {
    ...sequenceRoutes(),
    [CAMPAIGNS]: () => json(200, { items: [campaignSummary()], next: null, nextCursor: null }),
    [CAMPAIGN]: () => json(200, campaign()),
    [CAMPAIGN_ENROLMENTS]: () =>
      json(200, {
        items: [
          enrolment({ needsALook: false }),
          enrolment({
            id: "enr_01JD0000000000000000000002",
            needsALook: true,
            name: "Rhea Kapoor",
            email: "rhea@bluekettle.example",
          }),
        ],
        next: null,
        nextCursor: null,
      }),
    [CONTACT_COUNTS]: () =>
      json(200, {
        items: [{ status: "active", stepsSent: 1, count: 2 }],
        replied: 0,
        stuck: ["enr_01JD0000000000000000000002:2"],
      }),
    [`GET ${API}/v1/sends/stuck?keys=enr_01JD0000000000000000000002%3A2`]: () =>
      json(200, {
        items: [
          {
            id: "msg_01JD0000000000000000000001",
            mailboxId: MAILBOX_ID,
            mailboxAddress: "sam@trybrightside.example",
            to: ["rhea@bluekettle.example"],
            threadId: null,
            purpose: "cold",
            idempotencyKey: "enr_01JD0000000000000000000002:2",
            status: "sending",
            createdAt: NOW - MS_PER_DAY,
          },
        ],
      }),
    [NEW_PEOPLE]: () => json(200, newPeople()),
    [RESEARCH]: () => json(200, personaResearch()),
    [DNC]: () =>
      json(200, {
        items: [
          { domain: "brightlinestudio.example", source: "csv", addedAt: NOW - MS_PER_DAY },
          { domain: "orbitalpr.example", source: "crm", addedAt: NOW - MS_PER_DAY },
        ],
        next: null,
        nextCursor: null,
      }),
    [`GET ${API}/v1/campaigns/directory?companyIds=co_01JD0000000000000000000001`]: () =>
      json(200, { contacts: [], companies: [] }),
    ...extra,
  };
}
