// T-059: the classifier on labelled request fixtures (F-047). Pure: no
// database, no network.
import { TRACKING_SIGNALS, trackingSignalsFrom } from "@ce/core/tracking-signals";
import { describe, expect, it } from "vitest";
import { AGENTS, LABELLED_REQUESTS, SENT_AT } from "./fixtures/requests.ts";
import { classifyHit, inClickBurst } from "./rules.ts";

describe("machine versus person rules", () => {
  for (const fixture of LABELLED_REQUESTS)
    it(`AC-F047-1 ${fixture.name}: ${fixture.label} (${fixture.reason})`, () => {
      const context = {
        sentAt: fixture.sentAt === undefined ? SENT_AT : fixture.sentAt,
        others: fixture.others ?? [],
      };
      expect(classifyHit(fixture.hit, context, TRACKING_SIGNALS)).toEqual({
        label: fixture.label,
        reason: fixture.reason,
      });
    });

  it("AC-F047-1 the labels follow the signals file: a network added in a new version is a vendor", () => {
    const hit = {
      kind: "click",
      method: "GET",
      userAgent: AGENTS.chrome,
      asn: 64500,
      linkPosition: 1,
      occurredAt: SENT_AT + 3_600_000,
    } as const;
    const context = { sentAt: SENT_AT, others: [] };
    expect(classifyHit(hit, context, TRACKING_SIGNALS).label).toBe("person");
    const next = trackingSignalsFrom({
      version: TRACKING_SIGNALS.version + 1,
      updated: "2026-12-01",
      relayNetworks: [],
      imageProxies: [],
      vendorNetworks: [{ name: "Example scanner", asns: [64500], userAgents: [] }],
      scannerUserAgents: [],
      browserUserAgents: ["AppleWebKit"],
    });
    expect(classifyHit(hit, context, next)).toEqual({ label: "machine", reason: "vendor_network" });
  });

  it("AC-F047-1 a click burst needs another link and another click", () => {
    const base = {
      kind: "click",
      method: "GET",
      userAgent: AGENTS.chrome,
      asn: 3320,
      linkPosition: 1,
      occurredAt: SENT_AT,
    } as const;
    expect(inClickBurst(base, [])).toBe(false);
    expect(inClickBurst(base, [{ ...base, kind: "open", linkPosition: null }])).toBe(false);
    expect(inClickBurst(base, [{ ...base, linkPosition: 2, occurredAt: SENT_AT + 2000 }])).toBe(
      true,
    );
    expect(inClickBurst(base, [{ ...base, linkPosition: 2, occurredAt: SENT_AT + 2001 }])).toBe(
      false,
    );
  });
});
