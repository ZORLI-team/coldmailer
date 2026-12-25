/**
 * A company's account in jsdom (CR-124): a price told to Raj, a note, Ana
 * introduced by Raj; `pendingJames` is a name Raj gave that is no contact yet (CR-130);
 * `usualDiscount` a commitment suggested from sent mail, and `timeline` a page of the
 * company's timeline (CR-131).
 */
import { API, json, type Routes } from "./fake-api.ts";

export const ACCOUNT_COMPANY = "co_01JD0000000000000000000001";
export const ACCOUNT = `GET ${API}/v1/companies/${ACCOUNT_COMPANY}/account`;
export const ADD_COMMITMENT = `POST ${API}/v1/companies/${ACCOUNT_COMPANY}/account/commitments`;
export const COMMITMENT_ID = "cmt_01JD0000000000000000000001";
export const REMOVE_COMMITMENT = `DELETE ${API}/v1/companies/${ACCOUNT_COMPANY}/account/commitments/${COMMITMENT_ID}`;
export const ADD_NOTE = `POST ${API}/v1/companies/${ACCOUNT_COMPANY}/account/notes`;
export const RAJ = "ct_01JD0000000000000000000011";
export const ANA = "ct_01JD0000000000000000000012";
/** Raj named James, who is not a contact yet (CR-130). */
export const REMOVE_JAMES = `DELETE ${API}/v1/companies/${ACCOUNT_COMPANY}/account/introductions/${RAJ}/James`;

export function pendingJames() {
  return {
    name: "James",
    introducedBy: RAJ,
    threadId: "thr_01JD0000000000000000000001",
    introducedAt: Date.UTC(2026, 10, 4, 10),
  };
}

const SAID = Date.UTC(2026, 10, 3, 10);

/** A commitment the AI suggested from mail sent to Raj (CR-131). */
export const SUGGESTION_ID = "cms_01JD0000000000000000000001";
export const KEEP_SUGGESTION = `POST ${API}/v1/companies/${ACCOUNT_COMPANY}/account/suggestions/${SUGGESTION_ID}/confirm`;
export const DISMISS_SUGGESTION = `POST ${API}/v1/companies/${ACCOUNT_COMPANY}/account/suggestions/${SUGGESTION_ID}/dismiss`;

export function usualDiscount(overrides: Record<string, unknown> = {}) {
  return {
    id: SUGGESTION_ID,
    kind: "discount",
    text: "the usual discount applies to your first order",
    value: null,
    contactId: RAJ,
    toAddress: "raj@copperleafdigital.example",
    saidAt: SAID,
    threadId: "thr_01JD0000000000000000000001",
    messageId: "msg_01JD0000000000000000000001",
    origin: "model",
    status: "suggested",
    decidedBy: null,
    decidedAt: null,
    commitmentId: null,
    ...overrides,
  };
}

/** The company's timeline (CR-131): its newest page, and the older one after `next`. */
export const TIMELINE = `GET ${API}/v1/companies/${ACCOUNT_COMPANY}/timeline`;
export const OLDER_CURSOR = "older-page";
export const OLDER_TIMELINE = `${TIMELINE}?cursor=${OLDER_CURSOR}`;

export function timeline(next: string | null = OLDER_CURSOR) {
  const thread = "thr_01JD0000000000000000000001";
  return {
    items: [
      {
        key: "note:acn_01JD0000000000000000000001:000002",
        type: "note_edited",
        at: SAID + 3_000,
        threadId: null,
        by: "u1",
        noteId: "acn_01JD0000000000000000000001",
        version: 2,
        text: "Ana signs off on new tools.",
      },
      {
        key: "msg:msg_01JD0000000000000000000002",
        type: "message",
        at: SAID + 2_000,
        threadId: thread,
        by: "raj@copperleafdigital.example",
        messageId: "msg_01JD0000000000000000000002",
        direction: "inbound",
        from: "raj@copperleafdigital.example",
        to: ["sam@brightside.example"],
        subject: "Re: Supplier payments",
        snippet: "Looks fair. Copying Ana, who decides.",
      },
      {
        key: `cmt:${COMMITMENT_ID}`,
        type: "commitment_made",
        at: SAID + 1_000,
        threadId: thread,
        by: "system",
        kind: "price",
        text: "The Team plan is $49 per user per month.",
        to: "Raj Patel",
      },
    ],
    next,
    nextCursor: next,
  };
}

export function olderTimeline() {
  return {
    items: [
      {
        key: "msg:msg_01JD0000000000000000000001",
        type: "message",
        at: SAID,
        threadId: "thr_01JD0000000000000000000001",
        by: "sam@brightside.example",
        messageId: "msg_01JD0000000000000000000001",
        direction: "outbound",
        from: "sam@brightside.example",
        to: ["raj@copperleafdigital.example"],
        subject: "Supplier payments",
        snippet: "Hi Raj, the Team plan is $49 per user per month.",
      },
    ],
    next: null,
    nextCursor: null,
  };
}

export function commitment(overrides: Record<string, unknown> = {}) {
  return {
    id: COMMITMENT_ID,
    kind: "price",
    text: "The Team plan is $49 per user per month.",
    value: { type: "price", currency: "USD", amount: 49, period: "user/month" },
    contactId: RAJ,
    toAddress: "raj@copperleafdigital.example",
    saidAt: SAID,
    threadId: "thr_01JD0000000000000000000001",
    messageId: "msg_01JD0000000000000000000001",
    source: "extracted",
    changedBy: "system",
    changedAt: SAID,
    ...overrides,
  };
}

export function account(overrides: Record<string, unknown> = {}) {
  return {
    companyId: ACCOUNT_COMPANY,
    domain: "copperleafdigital.example",
    people: [
      {
        domain: "copperleafdigital.example",
        people: [
          {
            id: RAJ,
            name: "Raj Patel",
            title: "Head of Ops",
            email: "raj@copperleafdigital.example",
          },
          { id: ANA, name: "Ana Lee", title: "CEO", email: "ana@copperleafdigital.example" },
        ],
      },
    ],
    relationships: [
      {
        id: "rel_01JD0000000000000000000001",
        kind: "introduced_by",
        contactId: ANA,
        relatedContactId: RAJ,
        threadId: null,
        source: "extracted",
        changedBy: "system",
        changedAt: SAID,
      },
    ],
    introductions: [],
    commitments: [commitment()],
    suggestions: [],
    notes: [
      {
        id: "acn_01JD0000000000000000000001",
        text: "Ana signs off on new tools.",
        version: 2,
        changedBy: "u1",
        changedAt: SAID,
        versions: [{ version: 1, text: "Ana signs.", changedBy: "u1", changedAt: SAID }],
      },
    ],
    threads: [
      {
        threadId: "thr_01JD0000000000000000000001",
        subject: "Supplier payments",
        contactId: RAJ,
        participants: ["raj@copperleafdigital.example"],
        lastActivityAt: SAID,
      },
    ],
    attributes: { company: [], contacts: [] },
    ...overrides,
  };
}

/** `GET` of one record's attribute values (CR-127). */
export const attributeValuesOf = (target: string, entityId: string) =>
  `GET ${API}/v1/attributes/values/${target}/${entityId}`;

export function accountRoutes(extra: Routes = {}): Routes {
  return {
    [ACCOUNT]: () => json(200, account()),
    [TIMELINE]: () => json(200, timeline()),
    [OLDER_TIMELINE]: () => json(200, olderTimeline()),
    [attributeValuesOf("company", ACCOUNT_COMPANY)]: () =>
      json(200, { target: "company", entityId: ACCOUNT_COMPANY, items: [] }),
    ...extra,
  };
}
