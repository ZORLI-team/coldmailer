/** The offer screens' answers in jsdom: the demo's InvoiceBot at version 2 with one approved answer. */
import { MS_PER_DAY } from "@ce/core/time";
import { API, json, readyRoutes, type Routes } from "./fake-api.ts";
import { goalRoutes } from "./goals.ts";

export const OFFER_ID = "ofr_01JD0000000000000000000001";
export const OFFER = `GET ${API}/v1/offers/${OFFER_ID}`;
export const VERSION_1 = `GET ${API}/v1/offers/${OFFER_ID}?version=1`;
export const SAVE = `PUT ${API}/v1/offers/${OFFER_ID}`;
export const LIST = `GET ${API}/v1/offers`;
export const CREATE = `POST ${API}/v1/offers`;
export const DRAFT = `POST ${API}/v1/offers/draft`;
export const ADD_ANSWER = `POST ${API}/v1/offers/${OFFER_ID}/answers`;
export const REMOVE_ANSWER = `DELETE ${API}/v1/offers/${OFFER_ID}/answers/1`;

const NOW = Date.UTC(2026, 10, 16);

export const QUESTION = "Does InvoiceBot work with QuickBooks Online?";

export function offer(overrides: Record<string, unknown> = {}) {
  return {
    id: OFFER_ID,
    version: 2,
    contentVersion: 2,
    name: "InvoiceBot",
    oneLiner: "InvoiceBot sends payment reminders and stops them when an invoice is paid.",
    productUrl: "https://invoicebot.example",
    valueProps: [
      "Sends payment reminders on the schedule you set",
      "Stops each reminder the moment a client pays",
    ],
    proofPoints: ["[Your proof point, from the offer]"],
    pricing: { text: "Pricing is shared on a call: [YOUR PRICE].", published: false },
    goal: "sell",
    ask: null,
    inReturn: [],
    notOffered: [],
    savedBy: "u1",
    savedAt: NOW - MS_PER_DAY,
    answers: [
      {
        number: 1,
        question: QUESTION,
        answer: "Yes. It reads your invoices in QuickBooks Online.",
        draftId: null,
        savedBy: "u1",
        savedAt: NOW - MS_PER_DAY,
      },
    ],
    usedForDrafts: true,
    createdAt: NOW - 3 * MS_PER_DAY,
    ...overrides,
  };
}

export function summary(overrides: Record<string, unknown> = {}) {
  return {
    id: OFFER_ID,
    name: "InvoiceBot",
    version: 2,
    usedForDrafts: true,
    updatedAt: NOW,
    ...overrides,
  };
}

export function offerRoutes(extra: Routes = {}): Routes {
  return {
    ...readyRoutes(),
    ...goalRoutes(),
    [LIST]: () => json(200, { items: [summary()], next: null, nextCursor: null }),
    [OFFER]: () => json(200, offer()),
    [VERSION_1]: () =>
      json(
        200,
        offer({
          contentVersion: 1,
          valueProps: ["Sends payment reminders on the schedule you set"],
        }),
      ),
    ...extra,
  };
}
