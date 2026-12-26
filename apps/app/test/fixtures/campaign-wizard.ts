/**
 * The new campaign wizard's answers in jsdom (T-093): one offer, two
 * personas (one for another offer), the demo's sequence, a mailbox, the
 * workspace's companies, and a draft the fake keeps as the API would: made
 * by `POST /v1/campaigns`, changed by `PUT`, read back with its launch
 * checks, and launched by `POST .../launch`.
 */
import { CAMPAIGN_ID, campaign, CAMPAIGNS, OFFERS, PERSONAS } from "./campaigns.ts";
import { API, json, type FakeNetwork, type Routes } from "./fake-api.ts";
import { OFFER_ID, PERSONA_ID, personaResearch, RESEARCH, summary } from "./personas.ts";
import { MAILBOX_ID, sequenceRoutes, SEQUENCE_ID } from "./sequences.ts";

export const DRAFT = `GET ${API}/v1/campaigns/${CAMPAIGN_ID}`;
export const UPDATE = `PUT ${API}/v1/campaigns/${CAMPAIGN_ID}`;
export const CREATE = `POST ${API}/v1/campaigns`;
export const LAUNCH = `POST ${API}/v1/campaigns/${CAMPAIGN_ID}/launch`;
export const COMPANIES = `GET ${API}/v1/companies`;
export const OTHER_PERSONA_ID = "prs_01JD0000000000000000000002";

const NOW = Date.UTC(2026, 10, 17);

export interface DraftState {
  name: string;
  status: "draft" | "active";
  mailboxIds: string[];
  footer: { postalAddress: string; optOutLine: string } | null;
  /** A launch check that fails besides the ones the draft's own fields fail. */
  failing?: "domain_failing" | null;
}

/** The draft as `GET /v1/campaigns/{id}` answers it: its checks follow its fields. */
export function draftAnswer(state: DraftState) {
  const checks = [
    {
      key: "pool",
      mailboxId: null,
      ok: state.mailboxIds.length > 0,
      problem: state.mailboxIds.length > 0 ? null : "pool_empty",
      slots: [],
    },
    ...state.mailboxIds.map((mailboxId) => ({
      key: "mailbox",
      mailboxId,
      ok: state.failing !== "domain_failing",
      problem: state.failing === "domain_failing" ? "domain_failing" : null,
      slots: [],
    })),
    {
      key: "footer",
      mailboxId: null,
      ok: state.footer !== null,
      problem: state.footer === null ? "footer_missing" : null,
      slots: [],
    },
    { key: "sequence", mailboxId: null, ok: true, problem: null, slots: [] },
  ];
  return campaign({
    name: state.name,
    status: state.status,
    launchedAt: state.status === "draft" ? null : NOW,
    mailboxIds: state.mailboxIds,
    subjects: [],
    footer: state.footer,
    checks,
    ready: checks.every((check) => check.ok),
  });
}

export const FOOTER = {
  postalAddress: "1 Example Street, London",
  optOutLine: "If this isn't relevant, reply 'stop' and I won't write again.",
};

export interface WizardNetwork {
  routes: Routes;
  state: { draft: DraftState | null };
  /** Lets the fake read what was sent, as the API would. */
  attach: (network: FakeNetwork) => void;
}

interface Sent {
  name?: string;
  mailboxIds?: string[];
  footer?: DraftState["footer"];
}

/** The wizard's routes over a draft the fake keeps; `draft` starts it as an agent left it. */
export function wizardRoutes(
  draft: DraftState | null = null,
  extra: Routes = {},
  companies = 7,
): WizardNetwork {
  const state: { draft: DraftState | null } = { draft };
  let network: FakeNetwork | null = null;
  const sent = (): Sent => {
    const body: unknown = network?.requests.at(-1)?.body;
    return typeof body === "object" && body !== null ? body : {};
  };
  const routes: Routes = {
    ...sequenceRoutes(),
    [CAMPAIGNS]: () => json(200, { items: [], next: null, nextCursor: null }),
    [RESEARCH]: () => json(200, personaResearch({ waiting: companies })),
    [OFFERS]: () =>
      json(200, {
        items: [
          { id: OFFER_ID, name: "InvoiceBot", version: 2, usedForDrafts: true, updatedAt: NOW },
        ],
        next: null,
        nextCursor: null,
      }),
    [PERSONAS]: () =>
      json(200, {
        items: [
          summary(),
          summary({
            id: OTHER_PERSONA_ID,
            name: "Founder of a seed-stage SaaS",
            version: 1,
            offer: { id: "ofr_01JD0000000000000000000009", name: "Other offer" },
            scope: "personal",
          }),
          summary({
            id: "prs_01JD0000000000000000000008",
            name: "Head of operations",
            version: 1,
            offer: null,
          }),
        ],
        next: null,
        nextCursor: null,
      }),
    [COMPANIES]: () =>
      json(200, {
        items: Array.from({ length: companies }, (_, index) => ({
          id: `co_01JD00000000000000000000${String(index + 10)}`,
          name: `Company ${String(index + 1)}`,
          domain: `company${String(index + 1)}.example`,
          employees: null,
          industry: null,
          location: null,
          status: "new",
          source: "csv",
          importId: null,
          addedBy: "u1",
          addedAt: NOW,
          people: 0,
        })),
        next: null,
        nextCursor: null,
      }),
    [CREATE]: () => {
      const body = sent();
      state.draft = {
        name: body.name ?? "",
        status: "draft",
        mailboxIds: body.mailboxIds ?? [],
        footer: body.footer ?? null,
      };
      return json(201, draftAnswer(state.draft));
    },
    [DRAFT]: () =>
      state.draft === null
        ? json(404, { error: { code: "core.not_found", message: "Not found" } })
        : json(200, draftAnswer(state.draft)),
    [UPDATE]: () => {
      if (state.draft === null) return json(404, {});
      state.draft = { ...state.draft, ...sent() };
      return json(200, draftAnswer(state.draft));
    },
    [LAUNCH]: () => {
      if (state.draft !== null) state.draft.status = "active";
      return json(200, state.draft === null ? {} : draftAnswer(state.draft));
    },
    ...extra,
  };
  return {
    routes,
    state,
    attach: (installed) => {
      network = installed;
    },
  };
}

export { CAMPAIGN_ID, MAILBOX_ID, OFFER_ID, PERSONA_ID, SEQUENCE_ID };
