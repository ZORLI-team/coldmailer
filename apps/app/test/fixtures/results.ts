/** The results screens' answers in jsdom: the demo campaign's month, and the threads behind a number. */
import { CAMPAIGN_ID, CAMPAIGNS, campaignSummary } from "./campaigns.ts";
import { API, json, readyRoutes, type Routes } from "./fake-api.ts";
import { PERSONA_ID } from "./personas.ts";
import { MAILBOX_ID } from "./sequences.ts";

export const RESULTS = `GET ${API}/v1/results`;
export const THREAD_ID = "thr_01JD0000000000000000000001";
export const CONTACT_ID = "ct_01JD0000000000000000000001";
export const COMPANY_ID = "co_01JD0000000000000000000001";
export const ANGLE_KEY = "hiring a billing role";
export const WRITER = "agent/Claude";
export const WRITER_LABEL = "Claude";

const NOW = Date.UTC(2026, 10, 17);

export const threadsOf = (query: string) => `GET ${API}/v1/results/threads?${query}`;

export function results(overrides: Record<string, unknown> = {}) {
  return {
    campaignId: null,
    days: 30,
    from: "2026-10-19",
    to: "2026-11-17",
    partial: false,
    totals: {
      sent: 1240,
      contacted: 620,
      replied: 96,
      positive: 31,
      unsubscribed: 6,
      bounced: 3,
      meetings: 14,
      wins: 4,
    },
    byWin: [
      {
        goal: "partner",
        goalName: "Partnership",
        win: "agreed",
        label: "Agreed to partner",
        count: 3,
        times: 5,
      },
      {
        goal: "mention",
        goalName: "Mention or link",
        win: "live",
        label: "The mention is live",
        count: 2,
        times: 2,
      },
    ],
    byPersona: [
      {
        key: PERSONA_ID,
        label: "Agency finance lead",
        sent: 1240,
        contacted: 620,
        replied: 96,
        positive: 31,
        unsubscribed: 6,
        bounced: 3,
        meetings: 14,
        wins: 4,
      },
    ],
    byWhyNow: [
      {
        key: "something_changed",
        label: "Something changed lately that causes the problem",
        sent: 300,
        contacted: 150,
        replied: 30,
        positive: 12,
        unsubscribed: 1,
        bounced: 1,
        meetings: 4,
      },
    ],
    byDay: [
      { day: "2026-12-18", sent: 640, replied: 60, positive: 20 },
      { day: "2026-12-19", sent: 600, replied: 36, positive: 11 },
    ],
    byAngle: [
      {
        key: ANGLE_KEY,
        label: "Hiring a billing role",
        sent: 412,
        contacted: 206,
        replied: 41,
        positive: 17,
        unsubscribed: 2,
        bounced: 1,
        meetings: 5,
      },
      {
        key: "many monthly retainers",
        label: "Many monthly retainers",
        sent: 828,
        contacted: 414,
        replied: 55,
        positive: 14,
        unsubscribed: 4,
        bounced: 1,
        meetings: 0,
      },
    ],
    bySubject: [
      {
        key: "a quick question",
        label: "A quick question, {{first_name}}",
        sent: 1240,
        contacted: 620,
        replied: 96,
        positive: 31,
        unsubscribed: 6,
        bounced: 3,
        meetings: 9,
      },
    ],
    byStep: [
      {
        key: "1",
        label: "1",
        sent: 620,
        contacted: 620,
        replied: 51,
        positive: 19,
        unsubscribed: 3,
        bounced: 1,
        meetings: 4,
      },
      {
        key: "2",
        label: "2",
        sent: 620,
        contacted: 0,
        replied: 45,
        positive: 12,
        unsubscribed: 3,
        bounced: 1,
        meetings: 10,
      },
    ],
    byMailbox: [
      {
        key: MAILBOX_ID,
        label: "sam@trybrightside.example",
        sent: 1240,
        contacted: 620,
        replied: 96,
        positive: 31,
        unsubscribed: 6,
        bounced: 3,
        meetings: 14,
      },
    ],
    byCampaign: [],
    byModel: [
      {
        key: `reply:${WRITER}`,
        kind: "reply",
        model: WRITER,
        label: WRITER_LABEL,
        drafts: 48,
        unedited: 25,
      },
      {
        key: `first_email:${WRITER}`,
        kind: "first_email",
        model: WRITER,
        label: WRITER_LABEL,
        drafts: 60,
        unedited: 41,
      },
    ],
    busyDomains: [],
    ...overrides,
  };
}

export function resultRoutes(extra: Routes = {}): Routes {
  return {
    ...readyRoutes(),
    [CAMPAIGNS]: () => json(200, { items: [campaignSummary()], next: null, nextCursor: null }),
    [RESULTS]: () => json(200, results()),
    [`${RESULTS}?campaignId=${CAMPAIGN_ID}&days=90`]: () =>
      json(200, results({ campaignId: CAMPAIGN_ID, days: 90 })),
    [threadsOf(`dimension=persona&key=${PERSONA_ID}&measure=positive`)]: () =>
      json(200, {
        items: [
          {
            enrollmentId: "enr_01JD0000000000000000000001",
            threadId: THREAD_ID,
            contactId: CONTACT_ID,
            companyId: COMPANY_ID,
            mailboxId: MAILBOX_ID,
            intent: "interested",
            at: NOW,
            readable: true,
          },
        ],
        next: null,
        nextCursor: null,
      }),
    [`GET ${API}/v1/campaigns/directory?contactIds=${CONTACT_ID}&companyIds=${COMPANY_ID}`]: () =>
      json(200, {
        contacts: [
          { id: CONTACT_ID, companyId: COMPANY_ID, name: "Priya Raman", title: "Finance lead" },
        ],
        companies: [
          {
            id: COMPANY_ID,
            name: "Northwind Studio",
            domain: "northwind.example",
            employees: 40,
            location: null,
            campaign: null,
          },
        ],
      }),
    ...extra,
  };
}
