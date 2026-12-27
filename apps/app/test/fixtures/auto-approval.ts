/** Automatic approval's answers in jsdom (CR-241): the workspace's checklist, off as it starts. */
import { API } from "./fake-api.ts";
import { CAMPAIGN_ID } from "./campaigns.ts";
import { DANIEL, RUN } from "./review.ts";

export const CHECKLIST = `GET ${API}/v1/auto-approval`;
export const SAVE_CHECKLIST = `PUT ${API}/v1/auto-approval`;
export const TAKE_BACK = `POST ${API}/v1/auto-approval/take-back`;

export const CHOICES = {
  enabled: false,
  minScore: 80,
  allowGuessed: false,
  readFirst: 10,
  perDay: 25,
};

export function autoApproval(overrides: Record<string, unknown> = {}) {
  return {
    ...CHOICES,
    version: 0,
    changedBy: null,
    changedAt: null,
    stopReason: null,
    takingBack: false,
    approvedToday: 0,
    unsent: 0,
    campaigns: [{ campaignId: CAMPAIGN_ID, name: "Agency finance leads", read: 4 }],
    newest: [],
    ...overrides,
  };
}

export const approvedOne = {
  contactId: DANIEL,
  runId: RUN,
  contactName: "Daniel Okafor",
  companyName: "Northwind Studio",
  approvedAt: Date.UTC(2026, 10, 16),
  waiting: true,
};
