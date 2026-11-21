/**
 * The sending domains API's Workers test harness, on top of the mailboxes
 * harness (its guards, caller, fake clock, MASTER_KEY and provisioned
 * workspaces): the fake resolver and fake Cloudflare API in place of the
 * domains' `fetch`, the domains on the same fake clock, mailboxes on a
 * domain written as T-023 stores them, and the workspace's rows and events.
 * Fake values only; no real host is asked.
 */
import { newId, type Id } from "@ce/core/ids";
import {
  asc,
  mailboxes,
  outboxEvents,
  resourceScopes,
  sendingDomainRechecks,
  sendingDomains,
} from "@ce/db";
import { afterAll, afterEach, beforeAll } from "vitest";
import { setDomainsClock } from "../http/index.ts";
import { setDomainsFetch } from "../network.ts";
import { clock, db, useMailboxesApi } from "../../mailboxes/fixtures/mailboxes-api.ts";
import { createFakeDns, passingGoogleDomain } from "./fake-dns.ts";

export {
  call,
  checked,
  clock,
  db,
  member,
  provisionedWorkspace,
  queues,
  send,
  vault,
  type As,
} from "../../mailboxes/fixtures/mailboxes-api.ts";

export const dns = createFakeDns();
export { passingGoogleDomain };

export function useDomainsApi(): void {
  useMailboxesApi();
  const previous: { clock?: () => number; fetch?: Parameters<typeof setDomainsFetch>[0] } = {};
  beforeAll(() => {
    previous.clock = setDomainsClock(() => clock.now());
    previous.fetch = setDomainsFetch(dns.fetch);
  });
  afterEach(() => {
    dns.reset();
  });
  afterAll(() => {
    if (previous.clock !== undefined) setDomainsClock(previous.clock);
    if (previous.fetch !== undefined) setDomainsFetch(previous.fetch);
  });
}

/** A unique domain for one test. */
export function uniqueDomain(label = "outreach"): string {
  return `${label}-${crypto.randomUUID().slice(0, 8)}.example`;
}

/** A connected mailbox at `address`, as T-023 stores one; answers its id. */
export async function mailboxAt(
  workspaceId: Id<"ws">,
  address: string,
  provider: "google" | "microsoft" | "smtp" = "google",
): Promise<Id<"mbx">> {
  const id = newId("mbx");
  const database = db();
  const workspace = database.forWorkspace(workspaceId);
  await database.batch([
    workspace.insert(mailboxes, {
      id,
      address,
      displayName: null,
      provider,
      providerAppId: null,
      providerAppScope: null,
      connectedBy: "owner",
      connectedAt: clock.now(),
    }),
    workspace.insert(resourceScopes, {
      resourceType: "mailbox",
      resourceId: id,
      ownerId: "owner",
      scope: "shared",
      state: "active",
    }),
  ]);
  clock.advance(1);
  return id;
}

/** The workspace's domains, its schedule rows and its domain events, oldest first. */
export async function domainRowsOf(workspaceId: Id<"ws">) {
  const workspace = db().forWorkspace(workspaceId);
  const domains = await workspace.select(sendingDomains);
  const ids = new Set(domains.map((row) => row.id));
  const schedule = (await db().forInstance().select(sendingDomainRechecks)).filter(
    (row) => row.domainWorkspaceId === workspaceId,
  );
  const events = (
    await workspace.select(outboxEvents, { orderBy: [asc(outboxEvents.occurredAt)] })
  ).filter((event) => event.type.startsWith("domain."));
  return { domains, ids, schedule, events };
}

export type DomainJson = {
  id: string;
  domain: string;
  status: string;
  main: boolean;
  sendsPaused: boolean;
  mailboxes: { addresses: string[]; max: number };
  records: {
    kind: string;
    status: string;
    problem: string | null;
    selector: string | null;
    fix: { type: string; host: string; value: string | null; writable: boolean } | null;
  }[];
};

/** Takes every domain off the recheck schedule, so a test counts only its own. */
export async function clearSchedule(): Promise<void> {
  const database = db();
  await database.batch([database.forInstance().delete(sendingDomainRechecks)]);
}
