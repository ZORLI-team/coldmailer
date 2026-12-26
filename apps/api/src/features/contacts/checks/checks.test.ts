// T-050: the built-in checks (AC-F039-2) and what they add up to: syntax,
// MX, the learned pattern and free mail. The resolver is a stand-in; no DNS
// is asked.
import type { ContactEmailChecks } from "@ce/db";
import { describe, expect, it } from "vitest";
import type { DnsResolver } from "../../domains/index.ts";
import { nameParts } from "../find/names.ts";
import { learnPattern } from "../find/patterns.ts";
import { memoizedMx, mxStatusOf } from "./mx.ts";
import { patternCheck, runChecks, type CheckDeps } from "./run.ts";
import { verdictOf } from "./verdict.ts";

const DOMAIN = "harborandpine.example";

function resolver(answers: Record<string, string[] | "failed">): DnsResolver & { asked: string[] } {
  const asked: string[] = [];
  return {
    asked,
    lookup(name) {
      asked.push(name);
      const answer = answers[name] ?? [];
      return Promise.resolve(
        answer === "failed" ? { status: "failed" } : { status: "ok", records: answer },
      );
    },
  };
}

function deps(dns: DnsResolver): CheckDeps {
  return { mx: memoizedMx(dns) };
}

const CHECKS: ContactEmailChecks = {
  syntax: true,
  mx: "found",
  pattern: "none",
  freeMail: false,
  verifier: null,
};

describe("address checks", () => {
  it("AC-F039-2 adds the checks up in order: syntax, MX, a stored verifier's no, source, then the learned pattern", () => {
    expect(verdictOf("page", { ...CHECKS, syntax: false })).toEqual({
      status: "invalid",
      reason: "syntax",
    });
    expect(verdictOf("page", { ...CHECKS, mx: "none" })).toEqual({
      status: "invalid",
      reason: "no_mx",
    });
    expect(verdictOf("page", { ...CHECKS, mx: "failed" })).toEqual({
      status: "unchecked",
      reason: "mx_unknown",
    });
    const verifier = { provider: "zerobounce", detail: null };
    expect(verdictOf("page", { ...CHECKS, verifier: { ...verifier, verdict: "invalid" } })).toEqual(
      {
        status: "invalid",
        reason: "verifier_invalid",
      },
    );
    expect(
      verdictOf("pattern", {
        ...CHECKS,
        pattern: "match",
        verifier: { ...verifier, verdict: "unavailable" },
      }),
    ).toEqual({ status: "valid", reason: "pattern_match" });
    expect(verdictOf("page", CHECKS)).toEqual({ status: "valid", reason: "seen_on_page" });
    expect(verdictOf("import", CHECKS)).toEqual({ status: "valid", reason: "imported" });
    // CR-222: a colleague gave it in a reply.
    expect(verdictOf("referral", CHECKS)).toEqual({ status: "valid", reason: "given_in_reply" });
    expect(verdictOf("pattern", { ...CHECKS, pattern: "weak" })).toEqual({
      status: "risky",
      reason: "pattern_weak",
    });
    expect(verdictOf("finder", { ...CHECKS, pattern: "mismatch" })).toEqual({
      status: "risky",
      reason: "pattern_mismatch",
    });
    expect(verdictOf("finder", CHECKS)).toEqual({ status: "risky", reason: "pattern_unknown" });
  });

  it("AC-F039-2 reads MX records: some, none, a null MX, or no answer", async () => {
    const dns = resolver({
      "a.example": ["10 mx.a.example."],
      "b.example": ["0 ."],
      "c.example": "failed",
    });
    expect(await mxStatusOf(dns, "a.example")).toBe("found");
    expect(await mxStatusOf(dns, "b.example")).toBe("none");
    expect(await mxStatusOf(dns, "c.example")).toBe("failed");
    expect(await mxStatusOf(dns, "d.example")).toBe("none");
    const once = memoizedMx(dns);
    await once("a.example");
    await once("a.example");
    expect(dns.asked.filter((name) => name === "a.example")).toHaveLength(2);
  });

  it("AC-F039-2 checks the learned pattern for the person's name", () => {
    const learned = learnPattern(
      [
        {
          name: { full: "Tom Becker", first: "Tom", last: "Becker" },
          address: `tom.becker@${DOMAIN}`,
        },
        { name: { full: "Ana Lima", first: "Ana", last: "Lima" }, address: `ana.lima@${DOMAIN}` },
      ],
      DOMAIN,
    );
    expect(patternCheck(learned, "Maya Okoro", `maya.okoro@${DOMAIN}`)).toBe("match");
    expect(patternCheck(learned, "Maya Okoro", `maya@${DOMAIN}`)).toBe("mismatch");
    expect(patternCheck(learned, null, `maya@${DOMAIN}`)).toBe("none");
    expect(patternCheck(null, "Maya Okoro", `maya@${DOMAIN}`)).toBe("none");
    const weak = learnPattern(
      [
        {
          name: nameParts("Tom Becker") ?? { full: "", first: "", last: null },
          address: `tom@${DOMAIN}`,
        },
      ],
      DOMAIN,
    );
    expect(patternCheck(weak, "Maya Okoro", `maya@${DOMAIN}`)).toBe("weak");
  });

  it("AC-F039-2 a malformed address is invalid and nothing is asked about it", async () => {
    const dns = resolver({});
    const result = await runChecks(deps(dns), {
      address: "tom@@x",
      source: "finder",
      pattern: "none",
    });
    expect(result).toMatchObject({
      status: "invalid",
      reason: "syntax",
      checks: { mx: "skipped" },
    });
    expect(dns.asked).toEqual([]);
  });

  it("CR-147 only a stored verifier's no is still believed when the address is checked again", async () => {
    const dns = resolver({ [DOMAIN]: ["10 mx.example."] });
    const input = { address: `Tom@${DOMAIN}`, source: "import", pattern: "none" } as const;
    const last = (verdict: "valid" | "risky" | "invalid" | "unavailable"): ContactEmailChecks => ({
      ...CHECKS,
      verifier: { provider: "zerobounce", verdict, detail: null },
    });
    expect(await runChecks(deps(dns), { ...input, last: last("invalid") })).toMatchObject({
      status: "invalid",
      reason: "verifier_invalid",
      checks: { verifier: { provider: "zerobounce", verdict: "invalid" } },
    });
    for (const verdict of ["valid", "risky", "unavailable"] as const)
      expect(await runChecks(deps(dns), { ...input, last: last(verdict) })).toMatchObject({
        status: "valid",
        reason: "imported",
        checks: { verifier: null },
      });
  });

  it("AC-F039-3 marks addresses at free mail services, whatever their status", async () => {
    const dns = resolver({ "gmail.com": ["5 gmail-smtp-in.l.google.com."] });
    const result = await runChecks(deps(dns), {
      address: "owen.price@gmail.com",
      source: "import",
      pattern: "none",
    });
    expect(result).toMatchObject({ status: "valid", checks: { freeMail: true } });
  });
});
