// T-085: removing a tracking domain keeps unsubscribe links already sent
// through it working (CR-089). The removed domain's hostname is kept for
// its workspace, serving only `/u/` for that workspace's tokens, until
// TRACKING_DOMAIN_REMOVED_KEEP_DAYS have passed; then the tracking_domains
// job lets it go. Against the fake Cloudflare API, a fake clock and a
// random MASTER_KEY; fake hostnames only.
import {
  TRACKING_DOMAIN_RECHECK_HOURS,
  TRACKING_DOMAIN_REMOVED_KEEP_DAYS,
} from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import { MS_PER_MINUTE } from "@ce/core/time";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import worker from "../../../index.ts";
import { errorOf } from "../../../http/fixtures/http.ts";
import { randomMasterKey } from "../../../platform/vault/fixtures/vault.ts";
import { addressHashOf } from "../../suppression/address.ts";
import { createUnsubscribeToken } from "../../suppression/token.ts";
import {
  clock,
  connectInstance,
  db,
  jobContext,
  member,
  provisionedWorkspace,
  saas,
  send,
  trackingRowsOf,
  uniqueHostname,
  useTrackingApi,
  type As,
  type TrackingDomainJson,
} from "../fixtures/tracking-api.ts";
import { checkDueTrackingDomains, trackingHostFor } from "../index.ts";

useTrackingApi();

const MASTER_KEY = randomMasterKey();
const bindings = { ...env, MASTER_KEY, API_BASE_URL: "https://api.brand-api.example" };
const DAY = 24 * 60 * MS_PER_MINUTE;
const KEEP = TRACKING_DOMAIN_REMOVED_KEEP_DAYS * DAY;

function fetchOn(url: string, init: RequestInit = {}) {
  return worker.fetch(new Request(url, init), bindings);
}

async function tokenFor(workspaceId: Id<"ws">): Promise<string> {
  const addressHash = await addressHashOf("prospect@acme.example");
  return createUnsubscribeToken(MASTER_KEY, { workspaceId, addressHash, messageId: null });
}

async function add(as: As, hostname: string) {
  return send("POST", "/v1/tracking-domains", as, { hostname });
}

/** A workspace with a domain that became active, as one that sent emails through it. */
async function activeDomain() {
  const { workspaceId } = await provisionedWorkspace();
  const as = member(workspaceId);
  await connectInstance(as);
  const hostname = uniqueHostname();
  const { domain } = await (await add(as, hostname)).json<{ domain: TrackingDomainJson }>();
  saas.activate(hostname);
  await send("POST", `/v1/tracking-domains/${domain.id}/check`, as);
  expect(await trackingHostFor(db(), workspaceId)).toBe(hostname);
  return { workspaceId, as, hostname, domain };
}

async function removed() {
  const active = await activeDomain();
  const response = await send("DELETE", `/v1/tracking-domains/${active.domain.id}`, active.as);
  expect(response.status).toBe(200);
  return active;
}

describe("removed tracking domains", () => {
  it("T-085 removing an active domain keeps its hostname and custom hostname for TRACKING_DOMAIN_REMOVED_KEEP_DAYS", async () => {
    const { workspaceId, hostname } = await removed();
    expect(saas.hostnames).toEqual([expect.objectContaining({ hostname })]);
    expect(saas.calls.filter((call) => call.startsWith("DELETE"))).toEqual([]);
    const rows = await trackingRowsOf(workspaceId);
    expect(rows.domains).toEqual([]);
    expect(rows.hostnames).toEqual([
      expect.objectContaining({
        hostname,
        removedAt: clock.now(),
        customHostnameId: saas.hostnames[0]?.id,
        dueAt: clock.now() + KEEP,
      }),
    ]);
    expect(rows.audit.map((row) => row.action)).toContain("tracking_domain.removed");
    expect(await trackingHostFor(db(), workspaceId)).toBeNull();
  });

  it("T-085 a removed domain's hostname answers its workspace's unsubscribe links only; opens, clicks and the root stay off", async () => {
    const { workspaceId, hostname } = await removed();
    const link = `https://${hostname}/u/${await tokenFor(workspaceId)}`;
    const confirm = await fetchOn(link);
    expect(confirm.status).toBe(200);
    expect(await confirm.text()).toContain("<form");
    const other = (await provisionedWorkspace()).workspaceId;
    const foreign = await fetchOn(`https://${hostname}/u/${await tokenFor(other)}`);
    expect(foreign.status).toBe(404);
    for (const path of ["/", "/robots.txt", "/o/anything", "/c/anything"]) {
      const response = await fetchOn(`https://${hostname}${path}`, { redirect: "manual" });
      expect(response.status, path).toBe(404);
    }
  });

  it("T-085 another workspace cannot add a kept hostname; the same workspace adding it again picks it back up", async () => {
    const { workspaceId, as, hostname } = await removed();
    const other = member((await provisionedWorkspace()).workspaceId);
    const taken = await add(other, hostname);
    expect(taken.status).toBe(409);
    expect((await errorOf(taken)).code).toBe("tracking_domain.already_added");

    const kept = saas.hostnames[0]?.id;
    saas.calls.length = 0;
    const again = await add(as, hostname);
    expect(again.status).toBe(201);
    const { domain } = await again.json<{ domain: TrackingDomainJson }>();
    expect(domain).toMatchObject({ hostname, status: "active", tracking: true });
    expect(saas.calls.filter((call) => call.startsWith("POST"))).toEqual([]);
    expect(saas.hostnames.map((record) => record.id)).toEqual([kept]);
    const rows = await trackingRowsOf(workspaceId);
    expect(rows.hostnames).toEqual([
      expect.objectContaining({
        hostname,
        domainId: domain.id,
        removedAt: null,
        customHostnameId: null,
      }),
    ]);
    const root = await fetchOn(`https://${hostname}/`, { redirect: "manual" });
    expect(root.status).toBe(302);
  });

  it("T-085 the tracking_domains job lets a kept hostname go once TRACKING_DOMAIN_REMOVED_KEEP_DAYS have passed", async () => {
    const { workspaceId, hostname } = await removed();
    clock.advance(KEEP - MS_PER_MINUTE);
    await checkDueTrackingDomains(jobContext());
    expect((await trackingRowsOf(workspaceId)).hostnames).toHaveLength(1);

    clock.advance(MS_PER_MINUTE);
    saas.down = true;
    await checkDueTrackingDomains(jobContext());
    const [kept] = (await trackingRowsOf(workspaceId)).hostnames;
    expect(kept?.dueAt).toBe(clock.now() + TRACKING_DOMAIN_RECHECK_HOURS * 60 * MS_PER_MINUTE);
    saas.down = false;

    clock.advance(TRACKING_DOMAIN_RECHECK_HOURS * 60 * MS_PER_MINUTE);
    await checkDueTrackingDomains(jobContext());
    expect((await trackingRowsOf(workspaceId)).hostnames).toEqual([]);
    expect(saas.hostnames).toEqual([]);
    const gone = await fetchOn(`https://${hostname}/u/${await tokenFor(workspaceId)}`);
    expect(gone.status).toBe(421);
    const other = member((await provisionedWorkspace()).workspaceId);
    expect((await add(other, hostname)).status).toBe(201);
  });

  it("T-085 removing a domain that never became active forgets it at once", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    await connectInstance(as);
    const hostname = uniqueHostname();
    const { domain } = await (await add(as, hostname)).json<{ domain: TrackingDomainJson }>();
    await send("DELETE", `/v1/tracking-domains/${domain.id}`, as);
    expect(saas.hostnames).toEqual([]);
    expect((await trackingRowsOf(workspaceId)).hostnames).toEqual([]);
    expect((await add(member((await provisionedWorkspace()).workspaceId), hostname)).status).toBe(
      201,
    );
  });
});
