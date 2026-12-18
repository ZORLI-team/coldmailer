/**
 * The angle writer's Workers test harness, on contact finding's, fit
 * scoring's and research's (the fake web, the fake model server behind a
 * fake Workers AI binding, the fake DNS, the fake clock, provisioned
 * workspaces): the demo agency's site, an offer and a persona that sells
 * it, a person the company already has, the model's extraction (two
 * quotes), fit score and angle answers, and the company's angles and
 * `angle.drafted` events. No real host or model is reached. Fake values
 * only.
 */
import type { Id } from "@ce/core/ids";
import { angles, asc, eq, outboxEvents } from "@ce/db";
import { CONTENT } from "../../personas/fixtures/personas.ts";
import { knownPerson } from "../../contacts/fixtures/contacts.ts";
import {
  db,
  extraction,
  importedCompany,
  member,
  northwindDomain,
  northwindSite,
  provisionedWorkspace,
  send,
} from "../../fit/fixtures/fit.ts";
import { cleanAngle, FACT_TEXTS } from "./context.ts";

export {
  clock,
  db,
  fitAnswer,
  researched,
  send,
  server,
  useResearch,
  web,
} from "../../fit/fixtures/fit.ts";
export { useContacts } from "../../contacts/fixtures/contacts.ts";
export { cleanAngle };

/** The angle writer's prompts (and its regeneration's). */
export const ANGLE_PROMPT = /^Write the angle of a first email/;
/** Fit scoring's prompt. */
export const FIT_PROMPT = /^The persona:/;

/** Northwind's extraction with two quotes: E1 the billing hire, E2 the retainers. */
export function angleExtraction(): Record<string, unknown> {
  return extraction({
    evidence: [
      { page: 2, quote: "Now hiring: Billing Coordinator.", supports: "signals" },
      { page: 3, quote: "We run monthly retainers for 120+ brands", supports: "who_they_serve" },
    ],
  });
}

export async function offerIn(as: ReturnType<typeof member>): Promise<string> {
  const response = await send("POST", "/v1/offers", as, {
    name: "InvoiceBot",
    oneLiner: FACT_TEXTS[0],
    productUrl: null,
    valueProps: [FACT_TEXTS[1]],
    proofPoints: [FACT_TEXTS[2]],
    pricing: { text: null, published: false },
  });
  if (response.status !== 201) throw new Error(`offer not created: ${String(response.status)}`);
  return (await response.json<{ id: string }>()).id;
}

/** A workspace with Northwind's site, an offer, a persona selling it and Daniel, the company's operations director. */
export async function angleSetUp(options: { offer?: boolean } = {}) {
  const domain = northwindDomain();
  northwindSite(domain);
  const { workspaceId } = await provisionedWorkspace();
  const companyId = await importedCompany(workspaceId, domain, {
    employees: 60,
    location: "Leeds, UK",
  });
  const as = member(workspaceId);
  const offerId = options.offer === false ? null : await offerIn(as);
  const response = await send("POST", "/v1/personas", as, { ...CONTENT, offerId });
  if (response.status !== 201) throw new Error(`persona not created: ${String(response.status)}`);
  const persona = {
    ...(await response.json<{ id: Id<"prs">; version: number }>()),
    actor: as.userId,
  };
  const contactId = await knownPerson(workspaceId, companyId, {
    name: "Daniel Okafor",
    email: null,
    title: "Operations Director",
  });
  return { domain, workspaceId, companyId, persona, offerId, contactId };
}
export type AngleSetUp = Awaited<ReturnType<typeof angleSetUp>>;

/** The company's angles (by contact) and their `angle.drafted` events, oldest first. */
export async function anglesOf(setUp: AngleSetUp) {
  const workspace = db().forWorkspace(setUp.workspaceId);
  const rows = await workspace.select(angles, {
    where: eq(angles.companyId, setUp.companyId),
    orderBy: [asc(angles.contactId), asc(angles.writtenAt)],
  });
  const events = (
    await workspace.select(outboxEvents, {
      where: eq(outboxEvents.subject, `contact:${setUp.contactId}`),
      orderBy: [asc(outboxEvents.occurredAt), asc(outboxEvents.id)],
    })
  )
    .filter((event) => event.type === "angle.drafted")
    .map((event) => ({
      payload: event.payload as Record<string, unknown>,
      actor: event.actor,
      correlationId: event.correlationId,
    }));
  return { rows, events };
}
