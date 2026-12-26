// T-057: tracking domains as Cloudflare for SaaS custom hostnames on the
// instance's zone (AC-F045-1), against a fake Cloudflare API. Fake tokens
// and hostnames only.
import { TRACKING_DOMAINS_MAX } from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import { errorOf } from "../../http/fixtures/http.ts";
import { connectSaas } from "./cloudflare/setup.ts";
import {
  call,
  checked,
  connectInstance,
  db,
  jobContext,
  logs,
  member,
  provisionedWorkspace,
  saas,
  send,
  TOKEN,
  trackingRowsOf,
  uniqueHostname,
  useTrackingApi,
  vault,
  ZONE,
  type As,
  type TrackingDomainJson,
} from "./fixtures/tracking-api.ts";
import { trackingHostFor } from "./index.ts";

useTrackingApi();

async function add(as: As, hostname: string, websiteUrl?: string) {
  return send("POST", "/v1/tracking-domains", as, {
    hostname,
    ...(websiteUrl === undefined ? {} : { websiteUrl }),
  });
}

async function added(as: As, hostname: string): Promise<TrackingDomainJson> {
  const response = await add(as, hostname);
  expect(response.status).toBe(201);
  return (await response.json<{ domain: TrackingDomainJson }>()).domain;
}

describe("tracking domains", () => {
  it("AC-F045-1 adding a tracking domain creates a custom hostname and shows the CNAME to add, then Pending and Active", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    await connectInstance(as);
    const hostname = uniqueHostname();
    const domain = await added(as, `  ${hostname.toUpperCase()}. `);
    expect(domain).toMatchObject({
      hostname,
      status: "pending",
      problem: "cname_pending",
      cname: { type: "CNAME", host: hostname, value: ZONE.fallbackOrigin },
      tracking: false,
    });
    expect(saas.hostnames).toEqual([
      expect.objectContaining({ zoneId: ZONE.id, hostname, status: "pending" }),
    ]);
    expect(saas.calls).toContain(`POST /zones/${ZONE.id}/custom_hostnames`);
    expect(await trackingHostFor(db(), workspaceId)).toBeNull();

    saas.set(hostname, "active", "pending_validation");
    const halfway = await send("POST", `/v1/tracking-domains/${domain.id}/check`, as);
    expect(await halfway.json()).toMatchObject({
      domain: { status: "pending", problem: "certificate_pending", tracking: false },
    });

    saas.activate(hostname);
    const check = await send("POST", `/v1/tracking-domains/${domain.id}/check`, as);
    expect(check.status).toBe(200);
    expect(await check.json()).toMatchObject({
      domain: { status: "active", problem: null, tracking: true },
    });
    const list = await call("/v1/tracking-domains", as);
    expect(await list.json()).toMatchObject({
      items: [{ hostname, status: "active", cname: { value: ZONE.fallbackOrigin } }],
      max: TRACKING_DOMAINS_MAX,
      setup: { configured: true, cnameTarget: ZONE.fallbackOrigin },
    });
    expect(await trackingHostFor(db(), workspaceId)).toBe(hostname);
    const rows = await trackingRowsOf(workspaceId);
    expect(rows.hostnames).toEqual([expect.objectContaining({ hostname, domainId: domain.id })]);
    expect(rows.audit.map((row) => row.action).sort()).toEqual([
      "tracking_domain.active",
      "tracking_domain.added",
    ]);
    expect(checked).toContain("settings.update");
    expect(checked).toContain("settings.read");
  });

  it("AC-F045-1 the instance admin connects the zone; the token is tested, kept in the vault and shown only masked", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const admin = member(workspaceId);
    saas.zones.push({ ...ZONE });
    const refused = await send("PUT", "/v1/tracking-domains/setup", admin, {
      zoneId: ZONE.id,
      token: TOKEN,
    });
    expect(refused.status).toBe(422);
    expect((await errorOf(refused)).code).toBe("tracking_domain.cloudflare_refused");

    saas.tokens.add(TOKEN);
    const saved = await send("PUT", "/v1/tracking-domains/setup", admin, {
      zoneId: ZONE.id,
      token: TOKEN,
    });
    expect(saved.status).toBe(200);
    const body = await saved.text();
    expect(body).not.toContain(TOKEN);
    expect(JSON.parse(body)).toEqual({
      configured: true,
      zoneId: ZONE.id,
      zoneName: ZONE.name,
      cnameTarget: ZONE.fallbackOrigin,
      masked: "••••9c1d",
    });
    expect((await vault().forInstance().get("tracking_domains.cloudflare_token")).reveal()).toBe(
      TOKEN,
    );
    expect(checked).toContain("instance_settings.update");
    const read = await call("/v1/tracking-domains/setup", admin);
    expect(await read.json()).toMatchObject({ configured: true, masked: "••••9c1d" });
    expect(checked).toContain("instance_settings.read");
    expect(JSON.stringify(logs)).not.toContain(TOKEN);

    const stale = await send(
      "PUT",
      "/v1/tracking-domains/setup",
      { ...admin, stale: true },
      {
        zoneId: ZONE.id,
        token: TOKEN,
      },
    );
    expect(stale.status).toBe(403);

    const gone = await send("DELETE", "/v1/tracking-domains/setup", admin);
    expect(await gone.json()).toMatchObject({ configured: false, zoneId: null, masked: null });
    const blocked = await add(admin, uniqueHostname());
    expect(blocked.status).toBe(409);
    expect((await errorOf(blocked)).code).toBe("tracking_domain.not_configured");
  });

  it("AC-F045-1 the CNAME target is the zone's fallback origin, or the one the admin names", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const admin = member(workspaceId);
    saas.tokens.add(TOKEN);
    saas.zones.push({ ...ZONE, fallbackOrigin: null });
    const missing = await send("PUT", "/v1/tracking-domains/setup", admin, {
      zoneId: ZONE.id,
      token: TOKEN,
    });
    expect(missing.status).toBe(422);
    expect((await errorOf(missing)).code).toBe("tracking_domain.no_cname_target");
    const named = await send("PUT", "/v1/tracking-domains/setup", admin, {
      zoneId: ZONE.id,
      token: TOKEN,
      cnameTarget: "Links.Zorli.Example",
    });
    expect(await named.json()).toMatchObject({ cnameTarget: "links.zorli.example" });
  });

  it("AC-F045-1 before the instance is set up, the screen says so and nothing can be added", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const list = await call("/v1/tracking-domains", as);
    expect(await list.json()).toEqual({
      items: [],
      max: TRACKING_DOMAINS_MAX,
      setup: { configured: false, cnameTarget: null },
    });
    const response = await add(as, uniqueHostname());
    expect(response.status).toBe(409);
    expect((await errorOf(response)).code).toBe("tracking_domain.not_configured");
    expect(saas.calls).toEqual([]);
  });

  it("T-057 refuses a hostname that is not one, one on the instance's zone, one already added, and more than TRACKING_DOMAINS_MAX", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    await connectInstance(as);
    for (const hostname of ["not a host", "https://track.brand.example", `links.${ZONE.name}`]) {
      const response = await add(as, hostname);
      expect(response.status).toBe(400);
      expect((await errorOf(response)).code).toBe("tracking_domain.invalid");
    }
    const website = await add(as, uniqueHostname(), "http://brand.example");
    expect((await errorOf(website)).code).toBe("tracking_domain.invalid_website");
    const first = uniqueHostname();
    await added(as, first);
    const other = member((await provisionedWorkspace()).workspaceId);
    const taken = await add(other, first);
    expect(taken.status).toBe(409);
    expect((await errorOf(taken)).code).toBe("tracking_domain.already_added");
    for (let count = 1; count < TRACKING_DOMAINS_MAX; count += 1) await added(as, uniqueHostname());
    const over = await add(as, uniqueHostname());
    expect(over.status).toBe(422);
    expect((await errorOf(over)).code).toBe("tracking_domain.limit_reached");
    expect(saas.hostnames).toHaveLength(TRACKING_DOMAINS_MAX);
  });

  it("T-057 the website defaults to the hostname's parent domain and can be changed", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    await connectInstance(as);
    const hostname = uniqueHostname();
    const domain = await added(as, hostname);
    expect(domain.websiteUrl).toBe(`https://${hostname.slice("track.".length)}`);
    const changed = await send("PATCH", `/v1/tracking-domains/${domain.id}`, as, {
      websiteUrl: "https://brand.example/about",
    });
    expect(await changed.json()).toMatchObject({
      domain: { websiteUrl: "https://brand.example/about" },
    });
    const rows = await trackingRowsOf(workspaceId);
    expect(rows.hostnames[0]?.websiteUrl).toBe("https://brand.example/about");
  });

  it("T-057 removing deletes the custom hostname and the rows; a Cloudflare refusal on add leaves nothing", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    await connectInstance(as);
    const domain = await added(as, uniqueHostname());
    const removed = await send("DELETE", `/v1/tracking-domains/${domain.id}`, as);
    expect(await removed.json()).toEqual({ removed: { id: domain.id } });
    expect(saas.hostnames).toEqual([]);
    const rows = await trackingRowsOf(workspaceId);
    expect(rows.domains).toEqual([]);
    expect(rows.hostnames).toEqual([]);
    expect(rows.audit.map((row) => row.action)).toContain("tracking_domain.removed");
    const again = await send("DELETE", `/v1/tracking-domains/${domain.id}`, as);
    expect(again.status).toBe(404);

    saas.down = true;
    const down = await add(as, uniqueHostname());
    expect(down.status).toBe(502);
    expect((await errorOf(down)).code).toBe("tracking_domain.cloudflare_unavailable");
    saas.down = false;
    saas.tokens.clear();
    const refused = await add(as, uniqueHostname());
    expect(refused.status).toBe(422);
    expect((await trackingRowsOf(workspaceId)).domains).toEqual([]);
  });

  it("CR-223 a website at the tracking hostname itself is refused, since it would redirect to itself", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    await connectInstance(as);
    const hostname = uniqueHostname();
    const looped = await add(as, hostname, `https://${hostname}/home`);
    expect(looped.status).toBe(400);
    expect(await looped.json()).toMatchObject({
      error: { code: "tracking_domain.invalid_website" },
    });
  });

  it("CR-223 a zone the API is not served from is refused, so the admin is never locked out", async () => {
    saas.tokens.add(TOKEN);
    saas.zones.push({ ...ZONE });
    const actor = { actor: "usr_admin", correlationId: newId("cor") };
    const connect = (host: string, API_BASE_URL?: string) =>
      connectSaas(jobContext(), { zoneId: ZONE.id, token: TOKEN }, actor, {
        host,
        env: { API_BASE_URL },
      });
    await expect(connect("api.elsewhere.example")).rejects.toMatchObject({
      code: "tracking_domain.would_lock_out",
    });
    const named = connect("api.elsewhere.example", "https://api.elsewhere.example");
    await expect(named).resolves.toMatchObject({ cnameTarget: ZONE.fallbackOrigin });
    await expect(connect(`api.${ZONE.name}`)).resolves.toBeDefined();
  });
});
