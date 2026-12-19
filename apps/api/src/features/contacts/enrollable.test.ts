// T-050: which addresses may be enrolled (AC-F039-3): valid ones, risky
// ones only when the workspace accepts risk, never free mail unless it is
// allowed; an address whose checks are older than REVERIFY_EMAIL_AFTER_DAYS
// is checked again first (AC-F039-4). Fake DNS and ZeroBounce only.
import { REVERIFY_EMAIL_AFTER_DAYS } from "@ce/core/constants";
import { ZEROBOUNCE_API_KEY_SECRET } from "@ce/adapters/verifiers";
import { newId, type Id } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import { contactEmails, type ContactEmailChecks } from "@ce/db";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { createEventRuntime } from "../../events/runtime.ts";
import { researchOverrides } from "../../workflows/research/overrides.ts";
import { contactAccountOf, contactsResolver } from "./context.ts";
import { enrollableAddress, type GateContext } from "./enrollable.ts";
import {
  clock,
  contactSettings,
  db,
  dns,
  FAKE_ZEROBOUNCE_KEY,
  providerKey,
  provisionedWorkspace,
  useContacts,
  useResearch,
  zeroBounce,
} from "./fixtures/contacts.ts";
import { emailRowOf } from "./store.ts";

useResearch();
useContacts();

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const DOMAIN = "fieldnotedesign.example";
const CHECKS: ContactEmailChecks = {
  syntax: true,
  mx: "found",
  pattern: "match",
  freeMail: false,
  verifier: null,
};

async function gate(workspaceId: Id<"ws">): Promise<GateContext> {
  const runtime = createEventRuntime(env, { now: () => clock.now() });
  const logger = createLogger({ correlationId: newId("cor"), sink: () => undefined });
  return {
    runtime,
    logger,
    account: contactAccountOf(runtime, logger, workspaceId, researchOverrides().masterKey),
    resolver: await contactsResolver(runtime, logger),
  };
}

async function checkedAddress(
  workspaceId: Id<"ws">,
  address: string,
  row: {
    status: "valid" | "risky" | "invalid" | "unchecked";
    checks?: Partial<ContactEmailChecks>;
    checkedAt?: number;
  },
) {
  const data = db();
  await data.batch([
    data.forWorkspace(workspaceId).insert(contactEmails, {
      address,
      contactId: newId("ct"),
      companyId: newId("co"),
      domain: address.slice(address.indexOf("@") + 1),
      source: "pattern",
      sourceDetail: "first",
      pattern: "first",
      status: row.status,
      reason: row.status === "valid" ? "pattern_match" : "pattern_weak",
      checks: { ...CHECKS, ...row.checks },
      foundAt: row.checkedAt ?? clock.now(),
      checkedAt: row.checkedAt ?? clock.now(),
      runId: null,
    }),
  ]);
}

describe("enrollable addresses", () => {
  it("AC-F039-3 a valid address may be enrolled; invalid, unchecked and unknown ones may not", async () => {
    const { workspaceId } = await provisionedWorkspace();
    await checkedAddress(workspaceId, `maya@${DOMAIN}`, { status: "valid" });
    await checkedAddress(workspaceId, `tom@${DOMAIN}`, { status: "invalid" });
    await checkedAddress(workspaceId, `ana@${DOMAIN}`, { status: "unchecked" });
    const context = await gate(workspaceId);
    expect(await enrollableAddress(context, workspaceId, ` Maya@${DOMAIN}`)).toMatchObject({
      allowed: true,
      email: { address: `maya@${DOMAIN}`, status: "valid" },
    });
    expect(await enrollableAddress(context, workspaceId, `tom@${DOMAIN}`)).toMatchObject({
      allowed: false,
      reason: "invalid",
    });
    expect(await enrollableAddress(context, workspaceId, `ana@${DOMAIN}`)).toMatchObject({
      allowed: false,
      reason: "unchecked",
    });
    expect(await enrollableAddress(context, workspaceId, `who@${DOMAIN}`)).toEqual({
      allowed: false,
      reason: "not_checked",
      email: null,
    });
    // Nothing was checked again: every check is fresh.
    expect(dns.asked).toEqual([]);
  });

  it("AC-F039-3 a risky address may be enrolled only when the workspace accepts risk", async () => {
    const { workspaceId } = await provisionedWorkspace();
    await checkedAddress(workspaceId, `rhea@${DOMAIN}`, { status: "risky" });
    const context = await gate(workspaceId);
    expect(await enrollableAddress(context, workspaceId, `rhea@${DOMAIN}`)).toMatchObject({
      allowed: false,
      reason: "risky",
    });
    await contactSettings(workspaceId, { acceptRisky: true });
    expect(await enrollableAddress(context, workspaceId, `rhea@${DOMAIN}`)).toMatchObject({
      allowed: true,
    });
  });

  it("AC-F039-3 free mail addresses are left out by default, even valid ones", async () => {
    const { workspaceId } = await provisionedWorkspace();
    await checkedAddress(workspaceId, "owen.price@gmail.com", {
      status: "valid",
      checks: { freeMail: true },
    });
    const context = await gate(workspaceId);
    expect(await enrollableAddress(context, workspaceId, "owen.price@gmail.com")).toMatchObject({
      allowed: false,
      reason: "free_mail",
    });
    await contactSettings(workspaceId, { allowFreeMail: true });
    expect(await enrollableAddress(context, workspaceId, "owen.price@gmail.com")).toMatchObject({
      allowed: true,
    });
  });

  it("AC-F039-4 an address checked longer ago than REVERIFY_EMAIL_AFTER_DAYS is checked again before it is answered", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const old = clock.now() - REVERIFY_EMAIL_AFTER_DAYS * MS_PER_DAY;
    await checkedAddress(workspaceId, `maya@${DOMAIN}`, { status: "valid", checkedAt: old });
    await checkedAddress(workspaceId, `lena@${DOMAIN}`, {
      status: "valid",
      checkedAt: old + MS_PER_DAY,
    });
    await contactSettings(workspaceId, { verifiers: ["zerobounce"] });
    await providerKey(workspaceId, ZEROBOUNCE_API_KEY_SECRET, FAKE_ZEROBOUNCE_KEY);
    dns.set(DOMAIN, "MX", [`10 mx.${DOMAIN}.`]);
    zeroBounce.statuses.set(`maya@${DOMAIN}`, "invalid");
    const context = await gate(workspaceId);
    // Within the window: answered from the last check, nothing asked.
    expect(await enrollableAddress(context, workspaceId, `lena@${DOMAIN}`)).toMatchObject({
      allowed: true,
    });
    expect(zeroBounce.checked).toEqual([]);
    // Past it: checked again (the verifier now says the mailbox is gone), and the result kept.
    expect(await enrollableAddress(context, workspaceId, `maya@${DOMAIN}`)).toMatchObject({
      allowed: false,
      reason: "invalid",
      email: { status: "invalid", reason: "verifier_invalid", checkedAt: clock.now() },
    });
    expect(zeroBounce.checked).toEqual([`maya@${DOMAIN}`]);
    expect(await emailRowOf(db().forWorkspace(workspaceId), `maya@${DOMAIN}`)).toMatchObject({
      status: "invalid",
      source: "pattern",
      sourceDetail: "first",
      foundAt: old,
      checkedAt: clock.now(),
    });
  });

  it("CR-139 a re-check DNS cannot answer keeps the last result instead of refusing the address", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const old = clock.now() - REVERIFY_EMAIL_AFTER_DAYS * MS_PER_DAY;
    await checkedAddress(workspaceId, `maya@${DOMAIN}`, { status: "valid", checkedAt: old });
    dns.failing.add(DOMAIN);
    const context = await gate(workspaceId);
    expect(await enrollableAddress(context, workspaceId, `maya@${DOMAIN}`)).toMatchObject({
      allowed: true,
      email: { status: "valid", checkedAt: old },
    });
    expect(await emailRowOf(db().forWorkspace(workspaceId), `maya@${DOMAIN}`)).toMatchObject({
      status: "valid",
      checkedAt: old,
    });
    dns.failing.delete(DOMAIN);
  });
});
