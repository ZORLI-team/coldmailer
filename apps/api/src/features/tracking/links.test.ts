// T-058: the pieces of link and open tracking that need no database: the
// rewrite of links and the open image, where a recipient may be, signed
// tokens, and IP truncation. Fake hosts and a random MASTER_KEY only.
import { newId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import { randomMasterKey } from "../../platform/vault/fixtures/vault.ts";
import { truncateIp } from "./ip.ts";
import { isUntracked, rewriteLinks, withOpenImage } from "./links.ts";
import { countriesOf, opensBlockedFor } from "./region.ts";
import { clickToken, openToken, readClickToken, readOpenToken } from "./token.ts";

const HOST = "track.brightside.example";
const urlFor = (position: number) => `https://${HOST}/c/T${String(position)}`;

describe("rewriting links", () => {
  it("AC-F046-1 every web link in the text and HTML becomes a tracking URL by position; the destinations are returned to store", () => {
    const text =
      "See https://brightside.example/pricing. Or (https://brightside.example/demo), " +
      "and again https://brightside.example/pricing; mail me at mailto:sam@brightside.example";
    const html =
      '<p><a href="https://brightside.example/pricing">pricing</a> ' +
      "<a href='https://brightside.example/case?a=1&amp;b=2'>case</a></p>";
    const result = rewriteLinks({ text, html, untracked: [], trackingHost: HOST }, urlFor);
    expect(result.links).toEqual([
      { position: 1, url: "https://brightside.example/pricing" },
      { position: 2, url: "https://brightside.example/demo" },
      { position: 3, url: "https://brightside.example/case?a=1&b=2" },
    ]);
    expect(result.text).toBe(
      `See ${urlFor(1)}. Or (${urlFor(2)}), and again ${urlFor(1)}; mail me at mailto:sam@brightside.example`,
    );
    expect(result.html).toBe(
      `<p><a href="${urlFor(1)}">pricing</a> <a href='${urlFor(3)}'>case</a></p>`,
    );
    expect(result.text).not.toContain("/pricing");
  });

  it("AC-F046-1 untracked links, the tracking host's own links and anything that is not a web link stay as written", () => {
    const text =
      "Book https://cal.example/sam/30min or https://brightside.example/a and " +
      `https://${HOST}/c/existing, ftp://files.example/x, https://`;
    const untracked = ["https://cal.example/*", "https://brightside.example/a"];
    const result = rewriteLinks({ text, html: null, untracked, trackingHost: HOST }, urlFor);
    expect(result.links).toEqual([]);
    expect(result.text).toBe(text);
    expect(result.html).toBeNull();
    expect(isUntracked("https://cal.example/sam", ["https://cal.example/*"])).toBe(true);
    expect(isUntracked("https://cal.example.evil/x", ["https://cal.example/*"])).toBe(false);
    expect(isUntracked("https://brightside.example/ab", ["https://brightside.example/a"])).toBe(
      false,
    );
  });

  it("CR-139 a text link ends at a curly quote, a guillemet or a dash written after it", () => {
    const text =
      "Read \u201chttps://brightside.example/guide\u201d, \u00abhttps://brightside.example/fr\u00bb " +
      "or https://brightside.example/demo\u2014it takes a minute.";
    const result = rewriteLinks({ text, html: null, untracked: [], trackingHost: HOST }, urlFor);
    expect(result.links.map((link) => link.url)).toEqual([
      "https://brightside.example/guide",
      "https://brightside.example/fr",
      "https://brightside.example/demo",
    ]);
    expect(result.text).toBe(
      `Read \u201c${urlFor(1)}\u201d, \u00ab${urlFor(2)}\u00bb or ${urlFor(3)}\u2014it takes a minute.`,
    );
  });
});

describe("the open image", () => {
  it("AC-F046-2 the open image goes into the HTML part, before </body> when there is one", () => {
    const image = `https://${HOST}/o/token`;
    expect(withOpenImage("<html><body><p>Hi</p></body></html>", image)).toBe(
      `<html><body><p>Hi</p><img src="${image}" width="1" height="1" alt="" style="border:0"></body></html>`,
    );
    expect(withOpenImage("<p>Hi</p>", image)).toBe(
      `<p>Hi</p><img src="${image}" width="1" height="1" alt="" style="border:0">`,
    );
  });

  it("AC-F046-2 opens are never tracked for TRACKING_BLOCKED_COUNTRIES: by time zone, address or company domain", () => {
    const base = { address: "priya@northwind.example", timeZone: null, companyDomain: null };
    expect(opensBlockedFor(base)).toBe(false);
    expect(opensBlockedFor({ ...base, timeZone: "America/New_York" })).toBe(false);
    expect(opensBlockedFor({ ...base, timeZone: "Europe/Paris" })).toBe(true);
    expect(opensBlockedFor({ ...base, timeZone: "Indian/Reunion" })).toBe(true);
    expect(opensBlockedFor({ ...base, address: "claire@exemple.fr" })).toBe(true);
    expect(opensBlockedFor({ ...base, companyDomain: "exemple.fr" })).toBe(true);
    expect(opensBlockedFor({ ...base, timeZone: "Europe/Berlin", companyDomain: "x.de" })).toBe(
      false,
    );
    expect([
      ...countriesOf({ ...base, timeZone: "Europe/London", companyDomain: "a.co.uk" }),
    ]).toEqual(["GB"]);
  });
});

describe("tracking tokens", () => {
  it("AC-F046-1 tokens are signed for one workspace and kind; altered, foreign or made-up tokens are refused", async () => {
    const key = randomMasterKey();
    const workspaceId = newId("ws");
    const messageId = newId("msg");
    const click = await clickToken(key, workspaceId, { messageId, position: 2 });
    expect(click).toMatch(/^msg_[0-9A-Z]{26}\.2\.[A-Za-z0-9_-]{22}$/);
    expect(await readClickToken(key, workspaceId, click)).toEqual({ messageId, position: 2 });
    const open = await openToken(key, workspaceId, messageId);
    expect(await readOpenToken(key, workspaceId, open)).toBe(messageId);

    const [, , mac = ""] = click.split(".");
    const refused = [
      click.replace(".2.", ".3."),
      `${newId("msg")}.2.${mac}`,
      `${click}x`,
      `${click}.1`,
      "https://evil.example",
      "",
    ];
    for (const token of refused) expect(await readClickToken(key, workspaceId, token)).toBeNull();
    expect(await readClickToken(key, newId("ws"), click)).toBeNull();
    expect(await readClickToken(randomMasterKey(), workspaceId, click)).toBeNull();
    // A click token is not an open token, nor the other way round.
    expect(await readOpenToken(key, workspaceId, `${messageId}.${mac}`)).toBeNull();
    const [, openMac = ""] = open.split(".");
    expect(await readClickToken(key, workspaceId, `${messageId}.1.${openMac}`)).toBeNull();
    await expect(clickToken(undefined, workspaceId, { messageId, position: 1 })).rejects.toThrow();
  });
});

describe("IP truncation", () => {
  it("AC-F046-3 IP addresses are truncated to IP_TRUNCATE_V4_BITS and IP_TRUNCATE_V6_BITS before storage", () => {
    expect(truncateIp("203.0.113.57")).toBe("203.0.113.0/24");
    expect(truncateIp("2001:db8:85a3:8d3:1319:8a2e:370:7348")).toBe("2001:db8:85a3::/48");
    expect(truncateIp("2001:db8::1")).toBe("2001:db8::/48");
    expect(truncateIp("::ffff:198.51.100.23")).toBe("198.51.100.0/24");
    expect(truncateIp("::1")).toBe("::/48");
    for (const bad of ["300.1.1.1", "1.2.3", "2001:db8:::1", "localhost", "", null])
      expect(truncateIp(bad)).toBeNull();
  });
});
