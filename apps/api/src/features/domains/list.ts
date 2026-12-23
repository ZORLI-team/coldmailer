/**
 * The workspace's sending domains as the screen shows them, with the
 * domains of its mailboxes that are not sending domains yet (to add with
 * one click), its main domain, and whether a Cloudflare token is saved.
 */
import type { Id } from "@ce/core/ids";
import { deliveryByDomain, noDelivery } from "../deliverability/by-domain.ts";
import type { DomainsContext } from "./context.ts";
import { cloudflareConnection, type CloudflareConnection } from "./cloudflare/token.ts";
import { mailboxesByDomain } from "./mailboxes.ts";
import { domainSettings } from "./settings.ts";
import { listDomains, type DomainRow } from "./store.ts";
import { viewOf, type DomainView } from "./view.ts";

export interface DomainList {
  items: DomainView[];
  /** Domains of connected mailboxes that are not sending domains, by name. */
  suggestions: string[];
  mainDomain: string | null;
  cloudflare: CloudflareConnection;
}

export async function listForWorkspace(
  context: DomainsContext,
  workspaceId: Id<"ws">,
): Promise<DomainList> {
  const { db } = context.runtime;
  const [rows, byDomain, mainDomain, cloudflare, delivery] = await Promise.all([
    listDomains(db, workspaceId),
    mailboxesByDomain(db, workspaceId),
    domainSettings(context.runtime, context.logger).mainDomain(workspaceId),
    cloudflareConnection(context, { workspaceId }),
    deliveryByDomain(db, workspaceId, context.runtime.now()),
  ]);
  const added = new Set(rows.map((row) => row.domain));
  return {
    items: rows.map((row) =>
      viewOf(
        row,
        byDomain.get(row.domain) ?? [],
        mainDomain,
        delivery.get(row.domain) ?? noDelivery(),
      ),
    ),
    suggestions: [...byDomain.keys()].filter((domain) => !added.has(domain)).sort(),
    mainDomain,
    cloudflare,
  };
}

/** One domain as the list shows it. */
export async function viewOne(
  context: DomainsContext,
  workspaceId: Id<"ws">,
  row: DomainRow,
): Promise<DomainView> {
  const { db } = context.runtime;
  const [byDomain, mainDomain, delivery] = await Promise.all([
    mailboxesByDomain(db, workspaceId),
    domainSettings(context.runtime, context.logger).mainDomain(workspaceId),
    deliveryByDomain(db, workspaceId, context.runtime.now()),
  ]);
  return viewOf(
    row,
    byDomain.get(row.domain) ?? [],
    mainDomain,
    delivery.get(row.domain) ?? noDelivery(),
  );
}
