/**
 * The HubSpot CRM adapter (AC-F048-4). An interested reply becomes, in the
 * workspace's HubSpot: the company (found by domain, else created with its
 * domain and name), the contact (found by email, else created with name and
 * job title) linked to the company, and one deal in the configured pipeline
 * and stage, linked to both, unless the contact (or, with no contact, the
 * company) already has a deal. Records HubSpot holds are never changed, and
 * every step finds before it creates, so a retried event adds nothing
 * twice: the deal is created with its links in one call. Do-not-contact
 * domains are those of companies whose lifecycle stage is opportunity,
 * customer or evangelist, read a page of CRM_PAGE_SIZE at a time.
 */
import { CRM_PAGE_SIZE } from "@ce/core/constants";
import { isAppError } from "@ce/core/errors";
import { z } from "zod";
import { normalizeDomain } from "../../discovery/domain.ts";
import {
  associationsSchema,
  hubspotClient,
  recordSchema,
  searchAnswerSchema,
  settled,
  type HubSpotClient,
  type HubSpotRecord,
} from "./client.ts";
import type { HubSpotConfig } from "./manifest.ts";
import type {
  CrmAdapter,
  CrmAdapterContext,
  CrmPerson,
  CrmSyncResult,
  InterestedReply,
} from "./types.ts";

/** Lifecycle stages whose companies must not get cold mail. */
export const HUBSPOT_DNC_STAGES = Object.freeze(["opportunity", "customer", "evangelist"]);
/** HubSpot's own association type ids (HUBSPOT_DEFINED): deal to contact, deal to company (primary). */
const DEAL_TO_CONTACT = 3;
const DEAL_TO_COMPANY = 5;
const STATUS_NOT_FOUND = 404;

type ObjectType = "companies" | "contacts" | "deals";

async function findBy(
  client: HubSpotClient,
  type: ObjectType,
  propertyName: string,
  value: string,
): Promise<HubSpotRecord | null> {
  const answer = settled(
    await client.call(
      {
        method: "POST",
        path: `/crm/v3/objects/${type}/search`,
        body: {
          filterGroups: [{ filters: [{ propertyName, operator: "EQ", value }] }],
          properties: [propertyName],
          limit: 1,
        },
      },
      searchAnswerSchema,
    ),
  );
  return answer.results[0] ?? null;
}

/** Finds the record by the property, else creates it; a lost race (409) finds it again. */
async function findOrCreate(
  client: HubSpotClient,
  type: ObjectType,
  key: { propertyName: string; value: string },
  properties: Record<string, string>,
): Promise<HubSpotRecord> {
  const found = await findBy(client, type, key.propertyName, key.value);
  if (found !== null) return found;
  const created = await client.call(
    { method: "POST", path: `/crm/v3/objects/${type}`, body: { properties } },
    recordSchema,
  );
  if (created !== "conflict") return created;
  return settled((await findBy(client, type, key.propertyName, key.value)) ?? "conflict");
}

/** The company with this id, or null when HubSpot no longer has it (deleted or merged). */
async function recordById(client: HubSpotClient, id: string): Promise<HubSpotRecord | null> {
  try {
    return settled(
      await client.call({ method: "GET", path: `/crm/v3/objects/companies/${id}` }, recordSchema),
    );
  } catch (error) {
    if (isAppError(error) && error.details["status"] === STATUS_NOT_FOUND) return null;
    throw error;
  }
}

/** HubSpot's properties for a new contact: only the ones known. */
export function contactProperties(person: CrmPerson): Record<string, string> {
  const words = (person.name ?? "").trim().split(/\s+/).filter(Boolean);
  const first = person.firstName ?? words[0] ?? null;
  const rest = words.length > 1 && words[0] === first ? words.slice(1).join(" ") : null;
  const properties: Record<string, string> = { email: person.email };
  if (first !== null) properties.firstname = first;
  if (rest !== null) properties.lastname = rest;
  if (person.title !== null) properties.jobtitle = person.title;
  return properties;
}

async function firstDealOf(
  client: HubSpotClient,
  type: "companies" | "contacts",
  id: string,
): Promise<string | null> {
  const answer = settled(
    await client.call(
      { method: "GET", path: `/crm/v4/objects/${type}/${id}/associations/deals` },
      associationsSchema,
    ),
  );
  const first = answer.results[0];
  return first === undefined ? null : String(first.toObjectId);
}

const link = (id: string, typeId: number) => ({
  to: { id },
  types: [{ associationCategory: "HUBSPOT_DEFINED", associationTypeId: typeId }],
});

async function syncInterested(
  client: HubSpotClient,
  config: HubSpotConfig,
  reply: InterestedReply,
): Promise<CrmSyncResult> {
  const { domain, name } = reply.company;
  const company =
    (reply.known === undefined ? null : await recordById(client, reply.known.companyId)) ??
    (await findOrCreate(
      client,
      "companies",
      { propertyName: "domain", value: domain },
      name === null ? { domain } : { domain, name },
    ));
  let contactId: string | null = null;
  if (reply.contact !== null) {
    const contact = await findOrCreate(
      client,
      "contacts",
      { propertyName: "email", value: reply.contact.email },
      contactProperties(reply.contact),
    );
    contactId = contact.id;
    settled(
      await client.call(
        {
          method: "PUT",
          path: `/crm/v4/objects/contacts/${contact.id}/associations/default/companies/${company.id}`,
        },
        z.unknown(),
      ),
    );
  }
  const existing =
    contactId === null
      ? await firstDealOf(client, "companies", company.id)
      : await firstDealOf(client, "contacts", contactId);
  if (existing !== null)
    return { companyId: company.id, contactId, dealId: existing, dealCreated: false };
  const deal = settled(
    await client.call(
      {
        method: "POST",
        path: "/crm/v3/objects/deals",
        body: {
          properties: {
            dealname: reply.dealName,
            pipeline: config.pipeline,
            dealstage: config.dealStage,
          },
          associations: [
            link(company.id, DEAL_TO_COMPANY),
            ...(contactId === null ? [] : [link(contactId, DEAL_TO_CONTACT)]),
          ],
        },
      },
      recordSchema,
    ),
  );
  return { companyId: company.id, contactId, dealId: deal.id, dealCreated: true };
}

async function doNotContactDomains(client: HubSpotClient, max: number): Promise<string[]> {
  const domains = new Set<string>();
  let after: string | undefined;
  do {
    const page = settled(
      await client.call(
        {
          method: "POST",
          path: "/crm/v3/objects/companies/search",
          body: {
            filterGroups: [
              {
                filters: [
                  { propertyName: "lifecyclestage", operator: "IN", values: HUBSPOT_DNC_STAGES },
                ],
              },
            ],
            properties: ["domain"],
            sorts: [{ propertyName: "hs_object_id", direction: "ASCENDING" }],
            limit: CRM_PAGE_SIZE,
            ...(after === undefined ? {} : { after }),
          },
        },
        searchAnswerSchema,
      ),
    );
    for (const record of page.results) {
      const domain = normalizeDomain(record.properties.domain ?? "");
      if (domain !== null && domains.size < max) domains.add(domain);
    }
    after = page.paging?.next?.after;
  } while (after !== undefined && domains.size < max);
  return [...domains];
}

export function createHubSpotAdapter(context: CrmAdapterContext<HubSpotConfig>): CrmAdapter {
  const client = hubspotClient(context.apiKey, context.fetch);
  return Object.freeze({
    syncInterested: (reply: InterestedReply) => syncInterested(client, context.config, reply),
    doNotContactDomains: (max: number) => doNotContactDomains(client, Math.max(0, max)),
  } satisfies CrmAdapter);
}
