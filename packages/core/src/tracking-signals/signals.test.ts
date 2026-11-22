import { describe, expect, it } from "vitest";
import file from "./signals.json" with { type: "json" };
import { TRACKING_SIGNALS, trackingSignalsFrom, triggersAutomations } from "./index.ts";

const SAFARI =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Safari/605.1.15";
const GOOGLE_PROXY =
  "Mozilla/5.0 (Windows NT 5.1; rv:11.0) Gecko Firefox/11.0 (via ggpht.com GoogleImageProxy)";

describe("tracking signals file", () => {
  it("AC-F047-1 signals come from a versioned data file of relay networks, vendor networks and scanner user agents", () => {
    expect(TRACKING_SIGNALS.version).toBe(file.version);
    expect(file.version).toBeGreaterThan(0);
    expect(file.relayNetworks.length).toBeGreaterThan(0);
    expect(file.vendorNetworks.length).toBeGreaterThan(0);
    expect(file.scannerUserAgents.length).toBeGreaterThan(0);
    // Every pattern compiles.
    for (const source of [
      ...file.scannerUserAgents,
      ...file.browserUserAgents,
      ...[...file.relayNetworks, ...file.imageProxies, ...file.vendorNetworks].flatMap(
        (each) => each.userAgents,
      ),
    ])
      expect(() => new RegExp(source, "i"), source).not.toThrow();
  });

  it("AC-F047-1 matches relay networks, image proxies, vendor networks, scanners and browsers", () => {
    expect(TRACKING_SIGNALS.match({ userAgent: "Mozilla/5.0", asn: 714 })).toEqual({
      relay: "Apple Mail Privacy Protection",
      imageProxy: null,
      vendorNetwork: null,
      scannerUserAgent: false,
      browser: false,
    });
    expect(TRACKING_SIGNALS.match({ userAgent: GOOGLE_PROXY, asn: 15169 })).toMatchObject({
      imageProxy: "Google image proxy",
      vendorNetwork: "Google",
      browser: false,
    });
    expect(TRACKING_SIGNALS.match({ userAgent: SAFARI, asn: 30031 })).toMatchObject({
      vendorNetwork: "Mimecast",
      browser: true,
    });
    for (const agent of [
      "python-requests/2.31.0",
      "curl/8.4.0",
      "Slackbot-LinkExpanding 1.0",
      "Googlebot/2.1",
    ])
      expect(TRACKING_SIGNALS.match({ userAgent: agent, asn: null }).scannerUserAgent, agent).toBe(
        true,
      );
    expect(TRACKING_SIGNALS.match({ userAgent: SAFARI, asn: 7922 })).toEqual({
      relay: null,
      imageProxy: null,
      vendorNetwork: null,
      scannerUserAgent: false,
      browser: true,
    });
    expect(TRACKING_SIGNALS.match({ userAgent: null, asn: null }).browser).toBe(false);
  });

  it("AC-F047-1 refuses a file without a version or with a bad pattern list", () => {
    expect(() => trackingSignalsFrom({ ...file, version: undefined })).toThrow();
    expect(() => trackingSignalsFrom({ ...file, scannerUserAgents: [""] })).toThrow();
    expect(trackingSignalsFrom({ ...file, version: file.version + 1 }).version).toBe(
      file.version + 1,
    );
  });

  it("AC-F047-2 only A person triggers automations", () => {
    expect(triggersAutomations("person")).toBe(true);
    expect(triggersAutomations("likely_person")).toBe(false);
    expect(triggersAutomations("machine")).toBe(false);
    expect(triggersAutomations(null)).toBe(false);
  });
});
