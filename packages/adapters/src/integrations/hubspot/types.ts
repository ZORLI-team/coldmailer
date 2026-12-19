/**
 * What a CRM adapter is (docs/ARCHITECTURE.md, Adapters; F-048): an
 * optional outside CRM a workspace turns on with its own key. It records a
 * prospect who answered with interest (their company, them and one deal),
 * and names the domains the CRM already holds as do-not-contact (companies
 * that are opportunities or customers there). The registry's `crm` kind
 * builds these. It never reads or writes mail, and no message text is ever
 * handed to it: only the company, the person and a deal name.
 */

/** A company, by its domain (lower case, without `www.`). */
export interface CrmCompany {
  readonly domain: string;
  /** Its name as imported; null when only the domain is known. */
  readonly name: string | null;
}

/** The person who replied. */
export interface CrmPerson {
  /** Lower case. */
  readonly email: string;
  readonly name: string | null;
  readonly firstName: string | null;
  readonly title: string | null;
}

/** An interested reply, as the CRM is told of it. */
export interface InterestedReply {
  readonly company: CrmCompany;
  /** Null when the reply came from no known contact with an address. */
  readonly contact: CrmPerson | null;
  /** The name a new deal gets. */
  readonly dealName: string;
  /**
   * The CRM's ids from an earlier sync of this company (CR-139): used
   * instead of a search, which can lag behind a record just created.
   */
  readonly known?: { readonly companyId: string } | undefined;
}

/** The CRM's ids for what was synced. */
export interface CrmSyncResult {
  readonly companyId: string;
  readonly contactId: string | null;
  readonly dealId: string;
  /** False when an existing deal of the contact (or company) was kept. */
  readonly dealCreated: boolean;
}

export interface CrmAdapter {
  /**
   * Finds or creates the company and the contact (never changing what the
   * CRM holds), links them, and adds one deal unless the contact (or, with
   * no contact, the company) already has one. Safe to repeat.
   */
  syncInterested(reply: InterestedReply): Promise<CrmSyncResult>;
  /** The domains of the CRM's companies that must not get cold mail, at most `max`. */
  doNotContactDomains(max: number): Promise<readonly string[]>;
}

export interface CrmAdapterContext<Config = unknown> {
  /** The adapter's settings, parsed with its manifest's config schema. */
  readonly config: Config;
  /** The workspace's own key (a private app token), read from the vault. */
  readonly apiKey: string;
  /** HTTP; tests pass a fake's. */
  readonly fetch: typeof fetch;
}
