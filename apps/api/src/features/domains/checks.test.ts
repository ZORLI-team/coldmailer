// T-028: the four DNS checks of a sending domain (AC-F022-1), over the
// DNS-over-HTTPS client and a fake resolver; no real resolver is asked.
import { newId } from "@ce/core/ids";
import { afterEach, describe, expect, it } from "vitest";
import { checkDomain, outcomeOf, parentDomains } from "./dns/checks.ts";
import { DEFAULT_DOH_URL, dohResolver, txtText } from "./dns/doh.ts";
import { createFakeDns, passingGoogleDomain } from "./fixtures/fake-dns.ts";
import { selectorsFor } from "./mailboxes.ts";
import { fixFor, withReports } from "./records.ts";
import { normalizeDomain } from "./model.ts";

const dns = createFakeDns();
const resolver = dohResolver({ url: DEFAULT_DOH_URL, fetch: dns.fetch });
const DOMAIN = "trybrightside.example";
const check = (selectors = ["google"]) => checkDomain(resolver, DOMAIN, selectors);

afterEach(() => {
  dns.reset();
});

describe("sending domain checks", () => {
  it("AC-F022-1 a domain passes only when MX, SPF, DKIM and DMARC all pass", async () => {
    passingGoogleDomain(dns, DOMAIN);
    const checks = await check();
    expect(outcomeOf(checks)).toBe("passing");
    expect(checks.mx).toMatchObject({ status: "pass", found: ["1 smtp.google.com."] });
    expect(checks.spf).toMatchObject({
      status: "pass",
      found: ["v=spf1 include:_spf.google.com ~all"],
    });
    expect(checks.dkim).toMatchObject({ status: "pass", selector: "google", found: [] });
    expect(checks.dmarc.status).toBe("pass");
    expect([...dns.hosts]).toEqual(["cloudflare-dns.com"]);
    for (const kind of ["MX", "TXT"] as const) {
      dns.reset();
      passingGoogleDomain(dns, DOMAIN);
      dns.remove(kind === "MX" ? DOMAIN : `_dmarc.${DOMAIN}`, kind);
      expect(outcomeOf(await check())).toBe("failing");
    }
  });

  it("AC-F022-1 names each record that is missing or invalid", async () => {
    const cases: [string, () => void, string, string, string | null][] = [
      [
        "no MX",
        () => {
          dns.remove(DOMAIN, "MX");
        },
        "mx",
        "missing",
        null,
      ],
      [
        "a null MX",
        () => {
          dns.set(DOMAIN, "MX", ["0 ."]);
        },
        "mx",
        "invalid",
        "null_mx",
      ],
      [
        "no SPF",
        () => {
          dns.set(DOMAIN, "TXT", ["google-site-verification=x"]);
        },
        "spf",
        "missing",
        null,
      ],
      [
        "two SPF records",
        () => {
          dns.add(DOMAIN, "TXT", "v=spf1 -all");
        },
        "spf",
        "invalid",
        "multiple_records",
      ],
      [
        "SPF letting anyone send",
        () => {
          dns.set(DOMAIN, "TXT", ["v=spf1 +all"]);
        },
        "spf",
        "invalid",
        "allows_anyone",
      ],
      [
        "no DKIM key",
        () => {
          dns.remove(`google._domainkey.${DOMAIN}`, "TXT");
        },
        "dkim",
        "missing",
        null,
      ],
      [
        "a revoked DKIM key",
        () => {
          dns.set(`google._domainkey.${DOMAIN}`, "TXT", ["v=DKIM1; p="]);
        },
        "dkim",
        "invalid",
        "key_revoked",
      ],
      [
        "no DMARC",
        () => {
          dns.remove(`_dmarc.${DOMAIN}`, "TXT");
        },
        "dmarc",
        "missing",
        null,
      ],
      [
        "DMARC without a policy",
        () => {
          dns.set(`_dmarc.${DOMAIN}`, "TXT", ["v=DMARC1; rua=mailto:x@y.example"]);
        },
        "dmarc",
        "invalid",
        "no_policy",
      ],
      [
        "two DMARC records",
        () => {
          dns.add(`_dmarc.${DOMAIN}`, "TXT", "v=DMARC1; p=reject");
        },
        "dmarc",
        "invalid",
        "multiple_records",
      ],
    ];
    for (const [label, breakIt, kind, status, problem] of cases) {
      dns.reset();
      passingGoogleDomain(dns, DOMAIN);
      breakIt();
      const checks = await check();
      expect(outcomeOf(checks), label).toBe("failing");
      expect(checks[kind as "mx"], label).toMatchObject({ status, problem });
      const others = (["mx", "spf", "dkim", "dmarc"] as const).filter((each) => each !== kind);
      for (const other of others) expect(checks[other].status, `${label}: ${other}`).toBe("pass");
    }
  });

  it("CR-168 a DMARC record without an address for reports passes with a warning", async () => {
    passingGoogleDomain(dns, DOMAIN);
    expect((await check()).dmarc.warning).toBeUndefined();
    for (const record of [
      "v=DMARC1; p=none",
      "v=DMARC1; p=none; rua=",
      "v=DMARC1; p=none; ruf=mailto:x@y.example",
    ]) {
      dns.set(`_dmarc.${DOMAIN}`, "TXT", [record]);
      const checks = await check();
      expect(checks.dmarc).toMatchObject({ status: "pass", warning: "no_reports" });
      expect(outcomeOf(checks)).toBe("passing");
    }
    expect(withReports("v=DMARC1; p=reject; rua= ;", "sam@x.example")).toBe(
      "v=DMARC1; p=reject; rua=mailto:sam@x.example",
    );
  });

  it("CR-139 a subdomain without DMARC passes on its parent's record, as receivers read it", async () => {
    const sub = `mail.${DOMAIN}`;
    passingGoogleDomain(dns, sub);
    dns.remove(`_dmarc.${sub}`, "TXT");
    expect((await checkDomain(resolver, sub, ["google"])).dmarc.status).toBe("missing");
    dns.set(`_dmarc.${DOMAIN}`, "TXT", ["v=DMARC1; p=reject; sp=quarantine"]);
    const checks = await checkDomain(resolver, sub, ["google"]);
    expect(checks.dmarc).toMatchObject({
      status: "pass",
      found: ["v=DMARC1; p=reject; sp=quarantine"],
    });
    expect(outcomeOf(checks)).toBe("passing");
    expect(parentDomains("a.b.example.co.uk")).toEqual([
      "b.example.co.uk",
      "example.co.uk",
      "co.uk",
    ]);
  });

  it("AC-F022-1 a Google domain's DKIM fix is a TXT record at Google's selector", async () => {
    const google = [
      { id: newId("mbx"), address: `sam@${DOMAIN}`, provider: "google" as const, connectedAt: 1 },
    ];
    expect(fixFor("dkim", DOMAIN, await check(["google"]), null, google)).toMatchObject({
      type: "TXT",
      host: `google._domainkey.${DOMAIN}`,
    });
  });

  it("AC-F022-1 DKIM is looked for at the selectors of the domain's providers, or the one named", async () => {
    expect(selectorsFor(null, [{ provider: "google" }])).toEqual(["google"]);
    expect(selectorsFor(null, [{ provider: "smtp" }])).toContain("selector1");
    expect(selectorsFor("s2024", [{ provider: "google" }])).toEqual(["s2024"]);
    expect(selectorsFor(null, [])).toContain("default");
    passingGoogleDomain(dns, DOMAIN);
    dns.remove(`google._domainkey.${DOMAIN}`, "TXT");
    dns.set(`selector2._domainkey.${DOMAIN}`, "TXT", ["v=DKIM1; k=rsa; p=MIGfMA0fake"]);
    const checks = await check(["selector1", "selector2"]);
    expect(checks.dkim).toMatchObject({ status: "pass", selector: "selector2" });
    expect(dns.asked).toContain(`selector1._domainkey.${DOMAIN} TXT`);
  });

  it("T-028 a resolver that fails leaves the check inconclusive, never passing", async () => {
    passingGoogleDomain(dns, DOMAIN);
    dns.failing.add(`_dmarc.${DOMAIN}`);
    const servfail = await check();
    expect(servfail.dmarc.status).toBe("lookup_failed");
    expect(outcomeOf(servfail)).toBe("inconclusive");
    dns.unreachable = true;
    const unreachable = await check();
    expect(
      [unreachable.mx, unreachable.spf, unreachable.dkim, unreachable.dmarc].map(
        (each) => each.status,
      ),
    ).toEqual(["lookup_failed", "lookup_failed", "lookup_failed", "lookup_failed"]);
    expect(outcomeOf(unreachable)).toBe("inconclusive");
    const unreadable = dohResolver({
      url: DEFAULT_DOH_URL,
      fetch: () => Promise.resolve(new Response("<html>not json</html>")),
    });
    expect(await unreadable.lookup(DOMAIN, "TXT")).toEqual({ status: "failed" });
    // A missing record still fails the domain even when another lookup failed.
    dns.unreachable = false;
    dns.remove(DOMAIN, "MX");
    expect(outcomeOf(await check())).toBe("failing");
  });

  it("T-028 DoH TXT strings are joined, and a name that does not exist has no records", async () => {
    expect(txtText('"v=spf1 include:_spf.google.com " "~all"')).toBe(
      "v=spf1 include:_spf.google.com ~all",
    );
    expect(txtText('"a \\"quoted\\" word"')).toBe('a "quoted" word');
    expect(await resolver.lookup("nowhere.example", "TXT")).toEqual({ status: "ok", records: [] });
  });

  it("T-028 only host names with two labels or more are domains", () => {
    expect(normalizeDomain(" TryBrightside.Example. ")).toBe("trybrightside.example");
    for (const bad of [
      "localhost",
      "sam@trybrightside.example",
      "https://x.example",
      "10.0.0.1",
      "-a.example",
      "",
    ])
      expect(normalizeDomain(bad), bad).toBeNull();
  });
});
