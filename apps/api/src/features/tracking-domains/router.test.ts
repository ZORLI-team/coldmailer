// T-057: the host router (AC-F045-2). Tracking domains are served on their
// own hostnames (the root redirects to the company website, robots.txt
// disallows crawling), unknown hosts are refused, and the instance's own
// hosts reach the API, through the Worker's own `fetch`. Fake hosts only.
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import worker from "../../index.ts";
import {
  connectInstance,
  member,
  provisionedWorkspace,
  send,
  uniqueHostname,
  useTrackingApi,
  ZONE,
  type TrackingDomainJson,
} from "./fixtures/tracking-api.ts";
import { resolveHost, routeByHost, trackingHostRoutes } from "./index.ts";

useTrackingApi();

const bindings = { ...env, API_BASE_URL: "https://api.brand-api.example" };

function fetchOn(url: string, init: RequestInit = {}) {
  return worker.fetch(new Request(url, init), bindings);
}

async function trackingDomain(websiteUrl?: string) {
  const { workspaceId } = await provisionedWorkspace();
  const as = member(workspaceId);
  await connectInstance(as);
  const hostname = uniqueHostname();
  const response = await send("POST", "/v1/tracking-domains", as, {
    hostname,
    ...(websiteUrl === undefined ? {} : { websiteUrl }),
  });
  expect(response.status).toBe(201);
  return { workspaceId, hostname, ...(await response.json<{ domain: TrackingDomainJson }>()) };
}

describe("the host router", () => {
  it("AC-F045-2 the root path of a tracking domain redirects to the company website", async () => {
    const { hostname } = await trackingDomain("https://brand.example/welcome");
    const response = await fetchOn(`https://${hostname}/`, { redirect: "manual" });
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("https://brand.example/welcome");
    expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    const head = await fetchOn(`https://${hostname}/`, { method: "HEAD", redirect: "manual" });
    expect(head.status).toBe(302);
    const post = await fetchOn(`https://${hostname}/`, { method: "POST" });
    expect(post.status).toBe(405);
  });

  it("AC-F045-2 robots.txt on a tracking domain disallows crawling", async () => {
    const { hostname } = await trackingDomain();
    const response = await fetchOn(`https://${hostname}/robots.txt`);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/plain");
    expect(await response.text()).toBe("User-agent: *\nDisallow: /\n");
  });

  it("AC-F045-2 unknown hosts are refused; the API is not served on a tracking domain", async () => {
    const { hostname } = await trackingDomain();
    const unknown = await fetchOn("https://track.stranger.example/");
    expect(unknown.status).toBe(421);
    expect(await unknown.text()).not.toContain("coldmailer");
    const health = await fetchOn(`https://${hostname}/health`);
    expect(health.status).toBe(404);
    const api = await fetchOn(`https://${hostname}/v1/tracking-domains`);
    expect(api.status).toBe(404);
  });

  it("AC-F045-2 the instance's own hosts reach the API: its zone, API_BASE_URL, workers.dev and this machine", async () => {
    await trackingDomain();
    for (const url of [
      `https://api.${ZONE.name}/health`,
      `https://${ZONE.fallbackOrigin}/health`,
      "https://api.brand-api.example/health",
      "https://coldmailer-api.zorli.workers.dev/health",
      "http://localhost:8787/health",
    ]) {
      const response = await fetchOn(url);
      expect(response.status, url).toBe(200);
    }
  });

  it("AC-F045-2 before Cloudflare for SaaS is set up, every host reaches the API", async () => {
    expect(await resolveHost(bindings, "track.stranger.example")).toBe("api");
    const response = await routeByHost(
      new Request("https://track.stranger.example/health"),
      bindings,
      () => new Response("api"),
    );
    expect(await response.text()).toBe("api");
  });

  it("CR-139 a tracking hostname keeps serving its links once the zone is disconnected", async () => {
    const { hostname, workspaceId } = await trackingDomain();
    const disconnected = await send("DELETE", "/v1/tracking-domains/setup", member(workspaceId));
    expect(disconnected.status).toBeLessThan(300);
    expect(await resolveHost(bindings, hostname)).toMatchObject({ hostname, workspaceId });
    expect(await resolveHost(bindings, "track.stranger.example")).toBe("api");
  });

  it("T-057 tracking hosts serve the paths features register, with the domain they belong to", async () => {
    const { hostname, workspaceId, domain } = await trackingDomain();
    const seen: unknown[] = [];
    const remove = trackingHostRoutes.define("/u/", (request, host) => {
      seen.push({ path: new URL(request.url).pathname, host });
      return new Response("unsubscribed");
    });
    try {
      const response = await fetchOn(`https://${hostname}/u/token-1`, { method: "POST" });
      expect(await response.text()).toBe("unsubscribed");
      expect(seen).toMatchObject([
        { path: "/u/token-1", host: { hostname, workspaceId, domainId: domain.id } },
      ]);
    } finally {
      remove();
    }
    const after = await fetchOn(`https://${hostname}/u/token-1`);
    expect(after.status).toBe(404);
  });
});
