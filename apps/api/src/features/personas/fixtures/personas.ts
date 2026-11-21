/**
 * The personas' Workers test harness, on the mailboxes harness (its guards
 * and caller, which record the permissions checked and refuse on request,
 * its fake clock and provisioned workspaces), and a persona as the editor
 * sends it: the demo's "Agency finance lead". Fake values only.
 */
import { FIT_THRESHOLD_DEFAULT, RESEARCH_MAX_PAGES } from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import { expect } from "vitest";
import { changeScope } from "../../../platform/ownership/index.ts";
import { db, send, type As } from "../../mailboxes/fixtures/mailboxes-api.ts";

export {
  db,
  member,
  provisionedWorkspace,
  send,
  useMailboxesApi as usePersonas,
  type As,
} from "../../mailboxes/fixtures/mailboxes-api.ts";

export const CONTENT = {
  name: "Agency finance lead",
  offerId: null as string | null,
  titles: {
    values: ["Head of Finance", "Finance Manager", "Operations Director", "Founder"],
    why: "In agencies this size, billing sits with finance or operations, or the founder.",
  },
  seniority: {
    values: ["founder", "head", "director", "manager"],
    why: "Someone who owns billing can say yes.",
  },
  companies: {
    industries: ["Marketing agencies", "Design studios", "IT services"],
    employeesMin: 20,
    employeesMax: 200,
    locations: ["US", "UK", "India"],
    why: "Monthly retainers mean many small invoices and no collections team.",
  },
  signals: {
    values: ["Hiring for accounts receivable, billing or collections"],
    why: "A billing hire means reminders are manual today.",
  },
  keywords: { values: ["monthly retainer"], why: "Agencies on retainers say so on their sites." },
  negatives: { values: ["debt recovery"], why: "Those firms chase debts for others." },
  pains: { values: ["Chasing late invoices by hand"], why: null },
  disqualifiers: {
    values: ["Fewer than 10 staff"],
    why: "You asked to skip small teams.",
  },
  research: {
    pages: ["Careers page", "Services page"],
    maxPages: RESEARCH_MAX_PAGES,
    fitThreshold: FIT_THRESHOLD_DEFAULT,
    why: "Job ads show a billing hire; services pages show retainers.",
  },
};

export interface PersonaAnswer {
  id: string;
  name: string;
  version: number;
  contentVersion: number;
  offer: { id: string; name: string | null } | null;
  scope: "personal" | "shared";
  mine: boolean;
  savedBy: string;
  titles: { values: string[]; why: string | null };
}

/** Creates a persona as `as`; answers it. */
export async function created(
  as: As,
  body: Record<string, unknown> = CONTENT,
): Promise<PersonaAnswer> {
  const response = await send("POST", "/v1/personas", as, body);
  expect(response.status).toBe(201);
  return await response.json<PersonaAnswer>();
}

/** Creates an offer in `as`'s workspace; answers its id. */
export async function offerOf(as: As): Promise<string> {
  const response = await send("POST", "/v1/offers", as, {
    name: "InvoiceBot",
    oneLiner: "InvoiceBot sends payment reminders and stops them when an invoice is paid.",
    productUrl: null,
    valueProps: [],
    proofPoints: [],
    pricing: { text: null, published: false },
  });
  expect(response.status).toBe(201);
  return (await response.json<{ id: string }>()).id;
}

/**
 * Shares (or un-shares) a persona as `as`, through the ownership feature's
 * `changeScope`, which `PUT /v1/resources/persona/{id}/scope` runs (its
 * route reads the caller's admin standing from BuildBase, which this
 * harness does not fake).
 */
export async function share(as: As, id: string, scope: "personal" | "shared") {
  return changeScope(db(), {
    viewer: { ...as, isAdmin: false, adminsReadPrivateContent: false },
    resource: { resourceType: "persona", resourceId: id },
    scope,
    correlationId: newId("cor"),
  });
}
