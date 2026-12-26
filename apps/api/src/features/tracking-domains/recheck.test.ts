// T-057: the scheduled checks (AC-F045-3). A pending domain is checked
// every few minutes until active, an active one daily; a broken CNAME or
// certificate pauses tracking for new emails until a check finds it
// active again. Against the fake Cloudflare API and a fake clock.
import {
  TRACKING_DOMAIN_PENDING_CHECK_MINUTES,
  TRACKING_DOMAIN_PENDING_EXPIRY_DAYS,
  TRACKING_DOMAIN_RECHECK_HOURS,
  TRACKING_DOMAIN_REMOVED_KEEP_DAYS,
} from "@ce/core/constants";
import { MS_PER_MINUTE } from "@ce/core/time";
import { describe, expect, it } from "vitest";
import { CRON_JOBS } from "../../cron/index.ts";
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
  type TrackingDomainJson,
} from "./fixtures/tracking-api.ts";
import { checkDueTrackingDomains, checkTrackingDomains, trackingHostFor } from "./index.ts";

useTrackingApi();

const HOUR = 60 * MS_PER_MINUTE;
const DAY = 24 * HOUR;

async function activeDomain() {
  const { workspaceId, archive } = await provisionedWorkspace();
  const as = member(workspaceId);
  await connectInstance(as);
  const hostname = uniqueHostname();
  const response = await send("POST", "/v1/tracking-domains", as, { hostname });
  const { domain } = await response.json<{ domain: TrackingDomainJson }>();
  saas.activate(hostname);
  await send("POST", `/v1/tracking-domains/${domain.id}/check`, as);
  expect(await trackingHostFor(db(), workspaceId)).toBe(hostname);
  return { workspaceId, hostname, domain, as, archive };
}

async function statusOf(workspaceId: Parameters<typeof trackingRowsOf>[0]) {
  const [row] = (await trackingRowsOf(workspaceId)).domains;
  return { status: row?.status, problem: row?.problem };
}

describe("tracking domain checks", () => {
  it("AC-F045-3 a daily check pauses tracking for new emails when the CNAME breaks, and resumes once fixed", async () => {
    const { workspaceId, hostname } = await activeDomain();
    saas.set(hostname, "moved", "active");
    clock.advance(TRACKING_DOMAIN_RECHECK_HOURS * HOUR - MS_PER_MINUTE);
    expect(await checkDueTrackingDomains(jobContext())).toBe(0);
    expect(await trackingHostFor(db(), workspaceId)).toBe(hostname);

    clock.advance(MS_PER_MINUTE);
    expect(await checkDueTrackingDomains(jobContext())).toBe(1);
    expect(await statusOf(workspaceId)).toEqual({ status: "paused", problem: "cname_moved" });
    expect(await trackingHostFor(db(), workspaceId)).toBeNull();
    const [row] = (await trackingRowsOf(workspaceId)).domains;
    expect(row?.pausedSince).toBe(clock.now());

    saas.activate(hostname);
    clock.advance(TRACKING_DOMAIN_RECHECK_HOURS * HOUR);
    expect(await checkDueTrackingDomains(jobContext())).toBe(1);
    expect(await statusOf(workspaceId)).toEqual({ status: "active", problem: null });
    expect(await trackingHostFor(db(), workspaceId)).toBe(hostname);
    expect((await trackingRowsOf(workspaceId)).audit.map((each) => each.action).sort()).toEqual([
      "tracking_domain.active",
      "tracking_domain.active",
      "tracking_domain.added",
      "tracking_domain.paused",
    ]);
  });

  it("AC-F045-3 a failed certificate or a removed custom hostname pauses tracking too", async () => {
    const { workspaceId, hostname } = await activeDomain();
    saas.set(hostname, "active", "expired");
    clock.advance(TRACKING_DOMAIN_RECHECK_HOURS * HOUR);
    await checkDueTrackingDomains(jobContext());
    expect(await statusOf(workspaceId)).toEqual({
      status: "paused",
      problem: "certificate_failed",
    });

    saas.hostnames.length = 0;
    clock.advance(TRACKING_DOMAIN_RECHECK_HOURS * HOUR);
    await checkDueTrackingDomains(jobContext());
    expect(await statusOf(workspaceId)).toEqual({ status: "paused", problem: "hostname_removed" });
    expect(await trackingHostFor(db(), workspaceId)).toBeNull();
  });

  it("T-057 a pending domain is checked every TRACKING_DOMAIN_PENDING_CHECK_MINUTES until it is active", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    await connectInstance(as);
    const hostname = uniqueHostname();
    await send("POST", "/v1/tracking-domains", as, { hostname });
    clock.advance(TRACKING_DOMAIN_PENDING_CHECK_MINUTES * MS_PER_MINUTE);
    expect(await checkDueTrackingDomains(jobContext())).toBe(1);
    expect(await statusOf(workspaceId)).toEqual({ status: "pending", problem: "cname_pending" });
    saas.activate(hostname);
    clock.advance(TRACKING_DOMAIN_PENDING_CHECK_MINUTES * MS_PER_MINUTE);
    expect(await checkDueTrackingDomains(jobContext())).toBe(1);
    expect(await statusOf(workspaceId)).toEqual({ status: "active", problem: null });
    const [entry] = (await trackingRowsOf(workspaceId)).hostnames;
    expect(entry?.dueAt).toBe(clock.now() + TRACKING_DOMAIN_RECHECK_HOURS * HOUR);
  });

  it("T-057 a check Cloudflare cannot answer keeps the status and is tried again at the next due time", async () => {
    const { workspaceId } = await activeDomain();
    saas.down = true;
    clock.advance(TRACKING_DOMAIN_RECHECK_HOURS * HOUR);
    expect(await checkDueTrackingDomains(jobContext())).toBe(0);
    expect(await statusOf(workspaceId)).toEqual({ status: "active", problem: null });
    const [entry] = (await trackingRowsOf(workspaceId)).hostnames;
    expect(entry?.dueAt).toBe(clock.now() + TRACKING_DOMAIN_RECHECK_HOURS * HOUR);
  });

  it("T-057 CR-139 CR-223 an archived workspace's domain is kept for the mail it sent, then leaves the schedule and Cloudflare", async () => {
    const { workspaceId, hostname, archive } = await activeDomain();
    await archive();
    clock.advance(TRACKING_DOMAIN_RECHECK_HOURS * HOUR);
    expect(await checkDueTrackingDomains(jobContext())).toBe(0);
    expect((await trackingRowsOf(workspaceId)).hostnames).toHaveLength(1);
    expect(saas.hostnames.map((each) => each.hostname)).toContain(hostname);
    saas.down = true;
    clock.advance(TRACKING_DOMAIN_REMOVED_KEEP_DAYS * DAY);
    expect(await checkDueTrackingDomains(jobContext())).toBe(0);
    expect((await trackingRowsOf(workspaceId)).hostnames).toHaveLength(1);
    saas.down = false;
    clock.advance(TRACKING_DOMAIN_RECHECK_HOURS * HOUR);
    expect(await checkDueTrackingDomains(jobContext())).toBe(0);
    expect((await trackingRowsOf(workspaceId)).hostnames).toEqual([]);
    expect(saas.hostnames.map((each) => each.hostname)).not.toContain(hostname);
  });

  it("CR-139 a domain still pending after TRACKING_DOMAIN_PENDING_EXPIRY_DAYS is removed, freeing its hostname", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    await connectInstance(as);
    const hostname = uniqueHostname();
    await send("POST", "/v1/tracking-domains", as, { hostname });
    clock.advance(TRACKING_DOMAIN_PENDING_EXPIRY_DAYS * DAY - MS_PER_MINUTE);
    expect(await checkDueTrackingDomains(jobContext())).toBe(1);
    expect(await statusOf(workspaceId)).toEqual({ status: "pending", problem: "cname_pending" });
    clock.advance(TRACKING_DOMAIN_PENDING_CHECK_MINUTES * MS_PER_MINUTE);
    expect(await checkDueTrackingDomains(jobContext())).toBe(0);
    const rows = await trackingRowsOf(workspaceId);
    expect([rows.domains, rows.hostnames]).toEqual([[], []]);
    expect(saas.hostnames.map((each) => each.hostname)).not.toContain(hostname);
    expect(rows.audit.map((entry) => entry.action)).toContain("tracking_domain.removed");
  });

  it("T-057 the checks run as the tracking_domains job of the every-minute Cron Trigger", () => {
    expect(CRON_JOBS["* * * * *"]?.["tracking_domains"]).toBe(checkTrackingDomains);
  });

  it("CR-223 an archived workspace's domain that never tracked anything is let go at once", async () => {
    const { workspaceId, archive } = await provisionedWorkspace();
    const as = member(workspaceId);
    await connectInstance(as);
    const hostname = uniqueHostname();
    await send("POST", "/v1/tracking-domains", as, { hostname });
    await archive();
    clock.advance(TRACKING_DOMAIN_PENDING_CHECK_MINUTES * MS_PER_MINUTE);
    await checkDueTrackingDomains(jobContext());
    expect((await trackingRowsOf(workspaceId)).hostnames).toEqual([]);
    expect(saas.hostnames.map((each) => each.hostname)).not.toContain(hostname);
  });
});
