// T-057: how Cloudflare's hostname and certificate statuses read as
// Pending, Active or Paused (AC-F045-1, AC-F045-3), and the hostname and
// website rules.
import { describe, expect, it } from "vitest";
import { CLOUDFLARE_API, cloudflareSaas } from "./cloudflare/client.ts";
import { createFakeSaas } from "./fixtures/fake-cloudflare.ts";
import {
  defaultWebsite,
  normalizeHostname,
  normalizeWebsite,
  problemOf,
  statusAfter,
  withinZone,
} from "./model.ts";
import { trackingDomainsSection } from "./settings.ts";

describe("tracking domain model", () => {
  it("AC-F045-1 a hostname is Pending until the CNAME is seen and the certificate issued, then Active", () => {
    expect(problemOf({ status: "pending", certificateStatus: "pending_validation" })).toBe(
      "cname_pending",
    );
    expect(problemOf({ status: "active", certificateStatus: "pending_issuance" })).toBe(
      "certificate_pending",
    );
    expect(problemOf({ status: "active", certificateStatus: "active" })).toBeNull();
    expect(
      problemOf({ status: "active_redeploying", certificateStatus: "pending_expiration" }),
    ).toBeNull();
    expect(statusAfter("pending", "cname_pending")).toBe("pending");
    expect(statusAfter("pending", null)).toBe("active");
  });

  it("AC-F045-3 once active, a moved CNAME, a failed certificate, a removed or blocked hostname pause it", () => {
    expect(problemOf({ status: "moved", certificateStatus: "active" })).toBe("cname_moved");
    expect(problemOf({ status: "active", certificateStatus: "expired" })).toBe(
      "certificate_failed",
    );
    expect(problemOf({ status: "active", certificateStatus: "validation_timed_out" })).toBe(
      "certificate_failed",
    );
    expect(problemOf(null)).toBe("hostname_removed");
    expect(problemOf({ status: "deleted", certificateStatus: null })).toBe("hostname_removed");
    expect(problemOf({ status: "blocked", certificateStatus: "active" })).toBe("blocked");
    expect(statusAfter("active", "cname_moved")).toBe("paused");
    expect(statusAfter("paused", "cname_pending")).toBe("paused");
    expect(statusAfter("paused", null)).toBe("active");
  });

  it("T-057 hostnames, websites and zones", () => {
    expect(normalizeHostname(" Track.Brand.Example. ")).toBe("track.brand.example");
    expect(normalizeHostname("https://track.brand.example")).toBeNull();
    expect(defaultWebsite("track.brand.example")).toBe("https://brand.example");
    expect(defaultWebsite("brand.example")).toBe("https://brand.example");
    expect(normalizeWebsite("https://brand.example/about")).toBe("https://brand.example/about");
    expect(normalizeWebsite("http://brand.example")).toBeNull();
    expect(normalizeWebsite("https://user:pass@brand.example")).toBeNull();
    expect(normalizeWebsite("not a url")).toBeNull();
    expect(withinZone("api.coldmailer.example", "coldmailer.example")).toBe(true);
    expect(withinZone("coldmailer.example", "coldmailer.example")).toBe(true);
    expect(withinZone("notcoldmailer.example", "coldmailer.example")).toBe(false);
  });

  it("CL-SEC-06 the token goes only to Cloudflare's API (or this machine), and the client maps its failures", async () => {
    const fake = createFakeSaas();
    fake.zones.push({ id: "zone-1", name: "Coldmailer.Example", fallbackOrigin: null });
    const client = cloudflareSaas({ fetch: fake.fetch, token: "fake-token", zoneId: "zone-1" });
    await expect(client.zone()).rejects.toMatchObject({
      code: "tracking_domain.cloudflare_refused",
    });
    fake.tokens.add("fake-token");
    expect(await client.zone()).toEqual({ id: "zone-1", name: "coldmailer.example" });
    expect(await client.fallbackOrigin()).toBeNull();
    expect(await client.hostname("ch-unknown")).toBeNull();
    await client.deleteHostname("ch-unknown");
    fake.down = true;
    await expect(client.zone()).rejects.toMatchObject({
      code: "tracking_domain.cloudflare_unavailable",
    });
    const setup = { zoneId: "zone-1", zoneName: null, cnameTarget: null };
    const accepts = (apiUrl: string) =>
      trackingDomainsSection.schema.safeParse({ ...setup, apiUrl }).success;
    expect(accepts(CLOUDFLARE_API)).toBe(true);
    expect(accepts("http://127.0.0.1:8899/client/v4")).toBe(true);
    expect(accepts("https://cloudflare.attacker.example/client/v4")).toBe(false);
    expect(accepts("http://api.cloudflare.com/client/v4")).toBe(false);
  });
});
