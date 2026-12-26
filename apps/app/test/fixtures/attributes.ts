/**
 * Settings: Attributes in jsdom (CR-127, CR-129, CR-130): the routes it
 * reads, two definitions (a company's quote currency, a member's calendar
 * link), their values, and a team of Fran (signed in) and Sam.
 */
import { ACCOUNT_COMPANY, attributeValuesOf } from "./account.ts";
import { API, json, readyRoutes } from "./fake-api.ts";
import { WORKSPACES, type FakeMember } from "./sdk.ts";

export const LIST = `GET ${API}/v1/attributes`;
export const ARCHIVED = `GET ${API}/v1/attributes?archived=true`;
export const CREATE = `POST ${API}/v1/attributes`;
export const ACCESS = `GET ${API}/v1/auth/access`;
export const MINE = attributeValuesOf("member", "me");
export const CURRENCY_ID = "atr_01JD0000000000000000000001";
export const CALENDAR_ID = "atr_01JD0000000000000000000002";
export const SET_CURRENCY = `PUT ${API}/v1/attributes/values/company/${ACCOUNT_COMPANY}/${CURRENCY_ID}`;
export const SET_CALENDAR = `PUT ${API}/v1/attributes/values/member/me/${CALENDAR_ID}`;
export const SAM = "u2";
export const SAMS = attributeValuesOf("member", SAM);
export const SET_SAMS_CALENDAR = `PUT ${API}/v1/attributes/values/member/${SAM}/${CALENDAR_ID}`;

/** Fran (signed in, u1) and Sam on the first workspace, plus a membership BuildBase did not fill in. */
export function team(): FakeMember[] {
  const workspace = WORKSPACES[0]?._id ?? "";
  return [
    {
      _id: "m1",
      workspace,
      user: { _id: "u1", name: "Fran Founder", email: "founder@example.com" },
      role: "admin",
    },
    {
      _id: "m2",
      workspace,
      user: { _id: SAM, name: "Sam Seller", email: "sam@example.com" },
      role: "user",
    },
    { _id: "m3", workspace, user: "u3", role: "user" },
  ];
}

export interface Definition {
  id: string;
  key: string;
  title: string;
  description: string;
  appliesTo: string;
  valueType: string;
  choices: string[] | null;
  archivedAt: number | null;
  changedBy: string;
  changedAt: number;
}

export const currency: Definition = {
  id: CURRENCY_ID,
  key: "price_quote_currency",
  title: "Quote currency",
  description: "Quote prices in this currency. Only mention it if they ask about price.",
  appliesTo: "company",
  valueType: "choice",
  choices: ["EUR", "USD"],
  archivedAt: null,
  changedBy: "u1",
  changedAt: 1,
};
export const calendar: Definition = {
  ...currency,
  id: CALENDAR_ID,
  key: "calendar_link",
  title: "Calendar link",
  description: "Offer this link when they want to meet.",
  appliesTo: "member",
  valueType: "text",
  choices: null,
};

export function valueOf(definition: Definition, value: unknown) {
  const { id, key, title, description, valueType, choices } = definition;
  return {
    attributeId: id,
    key,
    title,
    description,
    valueType,
    choices,
    value,
    setBy: value === null ? null : "u1",
    setAt: value === null ? null : 1,
  };
}

export function access(permissions: string[]) {
  return () => json(200, { access: { role: "member", isOwner: false, permissions } });
}

export function settingsRoutes(items: unknown[], permissions: string[]) {
  return {
    ...readyRoutes(),
    [LIST]: () => json(200, { items, next: null, nextCursor: null }),
    [ARCHIVED]: () => json(200, { items: [], next: null, nextCursor: null }),
    [ACCESS]: access(permissions),
    [MINE]: () => json(200, { target: "member", entityId: "u1", items: [valueOf(calendar, null)] }),
  };
}
