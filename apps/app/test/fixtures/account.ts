/**
 * A company's account in jsdom (CR-124): a price told to Raj, a note, Ana
 * introduced by Raj; `pendingJames` is a name Raj gave that is no contact yet (CR-130).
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
    [attributeValuesOf("company", ACCOUNT_COMPANY)]: () =>
      json(200, { target: "company", entityId: ACCOUNT_COMPANY, items: [] }),
    ...extra,
  };
}
