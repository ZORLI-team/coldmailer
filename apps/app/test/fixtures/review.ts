/** The review screens' answers in jsdom: the demo's queue, Northwind's angle, and a persona's calibration. */
import { API, json, type Routes } from "./fake-api.ts";
import { PERSONA_ID, personaRoutes } from "./personas.ts";
import { CAMPAIGN_ID, campaignRoutes } from "./campaigns.ts";

export const QUEUE = `GET ${API}/v1/review`;
export const NEXT_CURSOR = "queue50";
export const NEXT = `GET ${API}/v1/review?cursor=${NEXT_CURSOR}`;
export const DANIEL = "ct_01JD0000000000000000000001";
export const RHEA = "ct_01JD0000000000000000000002";
export const RUN = "cor_01JD0000000000000000000001";
export const ITEM = `GET ${API}/v1/review/${DANIEL}?runId=${RUN}`;
export const APPROVE = `POST ${API}/v1/review/${DANIEL}/approve`;
export const REJECT = `POST ${API}/v1/review/${DANIEL}/reject`;
export const UNDO_REJECT = `POST ${API}/v1/review/${DANIEL}/reject/undo`;
export const CALIBRATION = `GET ${API}/v1/personas/${PERSONA_ID}/calibration`;
export const START = `POST ${API}/v1/personas/${PERSONA_ID}/calibration`;
export const APPLY = `POST ${API}/v1/personas/${PERSONA_ID}/proposals/apply`;
export const NORTHWIND_ID = "co_01JD0000000000000000000001";
export const MARK = `PUT ${API}/v1/personas/${PERSONA_ID}/calibration/marks/${NORTHWIND_ID}`;

const NOW = Date.UTC(2026, 10, 16);

export function queueItem(overrides: Record<string, unknown> = {}) {
  return {
    contactId: DANIEL,
    companyId: NORTHWIND_ID,
    runId: RUN,
    personaId: PERSONA_ID,
    personaName: "Agency finance lead",
    companyName: "Northwind Studio",
    contactName: "Daniel Okafor",
    title: "Operations Director",
    email: {
      address: "daniel@northwindstudio.example",
      status: "valid",
      reason: "seen_on_page",
      source: "page",
      foundWith: null,
      checkedAt: NOW,
    },
    score: 82,
    status: "ready",
    ...overrides,
  };
}

export const SLOTS = {
  subject: "Reminders for 120+ retainers",
  opener: "Northwind runs monthly retainers for 120+ brands and is hiring a billing coordinator.",
  bridge: "InvoiceBot sends reminders and stops each one the moment a client pays.",
  ask: "Worth a 15-minute look next week?",
};

export function reviewItem(overrides: Record<string, unknown> = {}) {
  return {
    contactId: DANIEL,
    companyId: NORTHWIND_ID,
    runId: RUN,
    personaId: PERSONA_ID,
    personaVersion: 3,
    personaName: "Agency finance lead",
    status: "ready",
    flagReason: null,
    skipped: null,
    failedChecks: [],
    attemptChecks: [[]],
    company: {
      name: "Northwind Studio",
      domain: "northwindstudio.example",
      brief: "Retainer agency of about 60 people, hiring billing help.",
    },
    fit: {
      score: 82,
      threshold: 60,
      reason: "Retainer agency, hiring billing.",
      status: "accepted",
    },
    contact: {
      name: "Daniel Okafor",
      title: "Operations Director",
      timeZone: "America/New_York",
      email: queueItem().email,
      refusal: null as string | null,
    },
    useCase: "Automate reminders for a large book of monthly retainer invoices.",
    pain: "A billing hire suggests reminders are sent by hand today.",
    sells: true,
    whyNow: "something_changed",
    doubt: "The billing hire may already have started.",
    writtenAt: 1_760_000_000_000,
    aiSlots: ["subject", "opener", "bridge", "ask"],
    slots: SLOTS,
    email: {
      subject: SLOTS.subject,
      body: `Hi Daniel,\n\n${SLOTS.opener}\n\n${SLOTS.bridge}\n\n${SLOTS.ask}`,
    },
    followUps: [] as {
      position: number;
      delayDays: number;
      subject: string | null;
      body: string;
    }[],
    sentBy: {
      campaignId: CAMPAIGN_ID,
      name: "Agency finance leads",
      otherSubjects: [] as string[],
    },
    claims: [
      {
        number: 1,
        text: "monthly retainers for 120+ brands",
        about: "prospect",
        sources: [
          {
            quote: "monthly retainers for 120+ brands",
            kind: "evidence",
            pageTitle: "Services page",
            url: "https://northwindstudio.example/services",
          },
        ],
      },
      {
        number: 2,
        text: "hiring a billing coordinator",
        about: "prospect",
        sources: [
          {
            quote: "Now hiring: Billing Coordinator",
            kind: "evidence",
            pageTitle: "Careers page",
            url: "https://northwindstudio.example/careers",
          },
        ],
      },
      {
        number: 3,
        text: "InvoiceBot sends reminders and stops each one the moment a client pays",
        about: "product",
        sources: [
          {
            quote: "Stops each reminder the moment a client pays",
            kind: "offer",
            pageTitle: null,
            url: null,
          },
        ],
      },
    ],
    review: null,
    autoApproval: null,
    edit: null,
    ...overrides,
  };
}

export function calibration(overrides: Record<string, unknown> = {}) {
  return {
    personaId: PERSONA_ID,
    personaVersion: 3,
    calibration: {
      personaVersion: 3,
      startedAt: NOW,
      rated: 1,
      sample: [
        {
          companyId: NORTHWIND_ID,
          name: "Northwind Studio",
          domain: "northwindstudio.example",
          research: "completed",
          brief: "Retainers for 120+ brands, hiring a billing coordinator.",
          fit: { status: "accepted", score: 82, reason: "Retainer agency." },
          mark: null,
        },
        {
          companyId: "co_01JD0000000000000000000002",
          name: "Lumen Works",
          domain: "lumenworks.example",
          research: "completed",
          brief: "Brand studio with a small billing team.",
          fit: { status: "accepted", score: 66, reason: "Brand studio." },
          mark: "not_fit",
        },
        {
          companyId: "co_01JD0000000000000000000003",
          name: "Kiln and Co",
          domain: "kilnandco.example",
          research: "running",
          brief: null,
          fit: null,
          mark: null,
        },
      ],
    },
    proposals: [{ key: "add_location:canada", kind: "add_location", value: "Canada", signals: 1 }],
    ...overrides,
  };
}

export function reviewRoutes(extra: Routes = {}): Routes {
  return {
    ...campaignRoutes(),
    ...personaRoutes(),
    [QUEUE]: () =>
      json(200, {
        items: [
          queueItem(),
          queueItem({
            contactId: RHEA,
            companyName: "Blue Kettle Marketing",
            contactName: "Rhea Kapoor",
            title: "Finance Manager",
            score: 76,
          }),
        ],
        next: null,
        nextCursor: null,
      }),
    [ITEM]: () => json(200, reviewItem()),
    [CALIBRATION]: () => json(200, calibration()),
    ...extra,
  };
}
