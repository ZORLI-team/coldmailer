/** Groups of first emails in jsdom (CR-185): one campaign with 21 waiting, a sample of two. */
import { ACCESS, access } from "./attributes.ts";
import { CAMPAIGN_ID } from "./campaigns.ts";
import { API, json, type Routes } from "./fake-api.ts";
import { DANIEL, ITEM, RHEA, RUN, reviewItem, reviewRoutes } from "./review.ts";

export const GROUP_ID = "egr_01JD0000000000000000000001";
export const GROUPS = `GET ${API}/v1/email-groups`;
export const START = `POST ${API}/v1/email-groups`;
export const GROUP = `GET ${API}/v1/email-groups/${GROUP_ID}`;
export const groupAction = (name: "approve" | "stop" | "send-back" | "undo") =>
  `POST ${API}/v1/email-groups/${GROUP_ID}/${name}`;

const COUNTS = {
  toRead: 2,
  read: 0,
  edited: 0,
  rest: 19,
  approvedTogether: 0,
  left: 0,
  unsent: 0,
};

export const sampled = (contactId: string, state = "waiting", why: string | null = null) => ({
  contactId,
  runId: RUN,
  contactName: contactId === DANIEL ? "Daniel Okafor" : "Rhea Kapoor",
  companyName: contactId === DANIEL ? "Northwind Studio" : "Blue Kettle Marketing",
  state,
  why,
});

const summary = {
  id: GROUP_ID,
  status: "reading",
  campaignId: CAMPAIGN_ID,
  campaignName: "Agencies in Europe",
  writtenWith: "v1",
  emails: 21,
  startedAt: Date.UTC(2026, 10, 16),
  stopReason: null,
  note: null,
  startedBy: null,
  decidedBy: null,
  decidedAt: null,
};

export function emailGroup(overrides: Record<string, unknown> = {}, counts = {}) {
  return {
    ...summary,
    counts: { ...COUNTS, ...counts },
    mayApproveRest: false,
    maySendBack: false,
    mayUndo: false,
    sample: [sampled(DANIEL), sampled(RHEA)],
    left: [],
    ...overrides,
  };
}

/** Every email of the sample is approved. */
export const allRead = (overrides: Record<string, unknown> = {}, counts = {}) =>
  emailGroup(
    {
      mayApproveRest: true,
      sample: [sampled(DANIEL, "approved"), sampled(RHEA, "approved")],
      ...overrides,
    },
    { toRead: 0, read: 2, ...counts },
  );

export function groupRoutes(group: () => unknown, extra: Routes = {}): Routes {
  return reviewRoutes({
    [ACCESS]: access(["drafts.approve"]),
    [GROUPS]: () =>
      json(200, {
        possible: [
          {
            campaignId: CAMPAIGN_ID,
            campaignName: "Agencies in Europe",
            writtenWith: "v1",
            emails: 21,
          },
        ],
        groups: [],
      }),
    [GROUP]: () => json(200, group()),
    [`${ITEM}&campaignId=${CAMPAIGN_ID}`]: () => json(200, reviewItem()),
    [`GET ${API}/v1/review/${RHEA}?runId=${RUN}&campaignId=${CAMPAIGN_ID}`]: () =>
      json(
        200,
        reviewItem({
          contactId: RHEA,
          company: { ...reviewItem().company, name: "Blue Kettle Marketing" },
        }),
      ),
    ...extra,
  });
}
