// T-050: the built-in checks (AC-F039-2) and what they add up to: syntax,
// MX, the learned pattern and free mail, then an outside verifier only when
// one is ready (a fake one here). The resolver is a stand-in; no DNS is asked.
import { createLogger } from "@ce/core/logger";
import { AppError } from "@ce/core/errors";
import type { ContactEmailChecks } from "@ce/db";
import { describe, expect, it } from "vitest";
import type { DnsResolver } from "../../domains/index.ts";
import { nameParts } from "../find/names.ts";
import { learnPattern } from "../find/patterns.ts";
import type { ReadyVerifier } from "../providers/providers.ts";
import { memoizedMx, mxStatusOf } from "./mx.ts";
import { patternCheck, runChecks, type CheckDeps } from "./run.ts";
import { verdictOf } from "./verdict.ts";

const logger = createLogger({ correlationId: "cor_test", sink: () => undefined });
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

const verifierAnswering = (
  answer: () => Promise<{ verdict: "valid" | "risky" | "invalid"; detail: string | null }>,
) => {
  const asked: string[] = [];
  const ready: ReadyVerifier = {
    provider: "zerobounce",
    adapter: {
      verify(address) {
        asked.push(address);
        return answer();
      },
    },
  };
  return { ready, asked };
};

function deps(dns: DnsResolver, verifier: ReadyVerifier | null = null): CheckDeps {
  return { mx: memoizedMx(dns), verifier: () => Promise.resolve(verifier), logger };
}

const CHECKS: ContactEmailChecks = {
  syntax: true,
  mx: "found",
  pattern: "none",
  freeMail: false,
  verifier: null,
};

describe("address checks", () => {
  it("AC-F039-2 adds the checks up in order: syntax, MX, verifier, source, then the learned pattern", () => {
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
    const { ready, asked } = verifierAnswering(() =>
      Promise.resolve({ verdict: "valid", detail: null }),
    );
    const result = await runChecks(deps(dns, ready), {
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
    expect(asked).toEqual([]);
  });

  it("AC-F039-2 the verifier is asked only for an address whose domain takes mail, and its verdict decides", async () => {
    const dns = resolver({ [DOMAIN]: ["10 mx.example."], "nomx.example": [] });
    const { ready, asked } = verifierAnswering(() =>
      Promise.resolve({ verdict: "invalid", detail: "invalid" }),
    );
    const checked = await runChecks(deps(dns, ready), {
      address: `Tom@${DOMAIN}`,
      source: "page",
      pattern: "match",
    });
    expect(checked).toMatchObject({
      status: "invalid",
      reason: "verifier_invalid",
      checks: { verifier: { provider: "zerobounce", verdict: "invalid", detail: "invalid" } },
    });
    const noMx = await runChecks(deps(dns, ready), {
      address: "tom@nomx.example",
      source: "page",
      pattern: "none",
    });
    expect(noMx.status).toBe("invalid");
    expect(asked).toEqual([`tom@${DOMAIN}`]);
  });

  it("AC-F039-2 a verifier that fails is recorded as unavailable and the built-in verdict stands", async () => {
    const dns = resolver({ [DOMAIN]: ["10 mx.example."] });
    const { ready } = verifierAnswering(() =>
      Promise.reject(
        new AppError({
          code: "verifier.unavailable",
          kind: "retryable",
          status: 503,
          description: "x",
        }),
      ),
    );
    const result = await runChecks(deps(dns, ready), {
      address: `tom@${DOMAIN}`,
      source: "import",
      pattern: "none",
    });
    expect(result).toMatchObject({
      status: "valid",
      reason: "imported",
      checks: { verifier: { verdict: "unavailable", detail: "verifier.unavailable" } },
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
