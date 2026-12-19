// T-050: contact finding as a step of the ResearchWorkflow, run locally by
// the Workers runtime: people from the company's saved pages first (at most
// MAX_CONTACTS_PER_COMPANY, matching the persona), their addresses from the
// page or the domain's learned pattern, the built-in checks (syntax, MX,
// pattern), and the outside finder and verifier only with the workspace's
// own key. Fake web, DNS, Hunter and ZeroBounce; nothing real is reached.
import { MAX_CONTACTS_PER_COMPANY, REVERIFY_EMAIL_AFTER_DAYS } from "@ce/core/constants";
import { HUNTER_API_KEY_SECRET } from "@ce/adapters/finders";
import { ZEROBOUNCE_API_KEY_SECRET } from "@ce/adapters/verifiers";
import { newId } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { createEventRuntime } from "../../events/runtime.ts";
import { suppressAddress } from "../suppression/index.ts";
import {
  clock,
  contactHosts,
  contactSettings,
  contactSetUp,
  dns,
  extraction,
  FAKE_HUNTER_KEY,
  FAKE_ZEROBOUNCE_KEY,
  hunter,
  knownPerson,
  peopleOf,
  providerKey,
  researched,
  server,
  useContacts,
  useResearch,
  zeroBounce,
  type ContactSetUp,
} from "./fixtures/contacts.ts";

useResearch();
useContacts();

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Research the agency: the extraction keeps no quote, so fit is left to a person and no fit call is made. */
async function run(setUp: ContactSetUp) {
  server.reply({ content: extraction({ evidence: [] }) });
  return await researched({ ...setUp, persona: setUp.persona });
}

describe("contact finding in the research run", () => {
  it("AC-F039-1 finds people on the saved team page first, at most MAX_CONTACTS_PER_COMPANY matching the persona", async () => {
    const setUp = await contactSetUp();
    const { output } = await run(setUp);
    expect(output).toMatchObject({ status: "thin" });
    const { people, emails } = await peopleOf(setUp.workspaceId, setUp.companyId);
    // The first three in page order whose titles the persona names; the Senior Designer matches
    // neither a title nor a seniority, Lena Fischer is past the cap, and the page's own
    // instruction is not followed.
    expect(people.map((person) => [person.name, person.title])).toEqual([
      ["James Okafor", "Head of Finance"],
      ["Priya Shah", "Founder"],
      ["Tom Becker", "Operations Director"],
    ]);
    expect(people).toHaveLength(MAX_CONTACTS_PER_COMPANY);
    expect(people.every((person) => person.addedBy === setUp.persona.actor)).toBe(true);
    expect(emails.map((email) => email.address).join(" ")).not.toContain("evil.example");
    // No outside provider was asked: only the resolver.
    expect(hunter.requested).toEqual([]);
    expect(zeroBounce.requested).toEqual([]);
    expect(new Set(contactHosts)).toEqual(new Set(["cloudflare-dns.com"]));
  });

  it("CR-139 an address on the suppression list is not added back by contact finding", async () => {
    const setUp = await contactSetUp();
    const runtime = createEventRuntime(env);
    await suppressAddress(
      { runtime, logger: createLogger({ correlationId: "cor_test", sink: () => undefined }) },
      {
        workspaceId: setUp.workspaceId,
        address: `james.okafor@${setUp.domain}`,
        reason: "unsubscribed",
        contactId: null,
        unsubscribe: null,
        actor: null,
        correlationId: newId("cor"),
      },
    );
    await run(setUp);
    const { people, emails } = await peopleOf(setUp.workspaceId, setUp.companyId);
    expect(people.map((person) => person.name)).not.toContain("James Okafor");
    expect(emails.map((email) => email.address)).not.toContain(`james.okafor@${setUp.domain}`);
  });

  it("AC-F039-2 learns the domain's pattern from the page's addresses and checks syntax, MX and pattern", async () => {
    const setUp = await contactSetUp();
    await run(setUp);
    const { people, emails } = await peopleOf(setUp.workspaceId, setUp.companyId);
    const byAddress = new Map(emails.map((email) => [email.address, email]));
    const priya = byAddress.get(`priya.shah@${setUp.domain}`);
    expect(priya).toMatchObject({
      source: "page",
      sourceDetail: `https://${setUp.domain}/team`,
      status: "valid",
      reason: "seen_on_page",
      pattern: "first.last",
      checks: { syntax: true, mx: "found", pattern: "match", freeMail: false, verifier: null },
    });
    expect(priya?.runId?.startsWith("cor_")).toBe(true);
    // Two addresses on the page follow first.last, so an address made from it is valid.
    const james = byAddress.get(`james.okafor@${setUp.domain}`);
    expect(james).toMatchObject({
      source: "pattern",
      sourceDetail: "first.last",
      status: "valid",
      reason: "pattern_match",
    });
    expect(people.find((person) => person.name === "James Okafor")?.email).toBe(
      `james.okafor@${setUp.domain}`,
    );
    expect(dns.asked).toEqual([`${setUp.domain} MX`]);
  });

  it("AC-F039-2 a domain without MX makes every address invalid, and an invalid address is given to no one", async () => {
    const setUp = await contactSetUp({ mx: false });
    await run(setUp);
    const { people, emails } = await peopleOf(setUp.workspaceId, setUp.companyId);
    expect(emails.map((email) => [email.status, email.reason])).toEqual([
      ["invalid", "no_mx"],
      ["invalid", "no_mx"],
      ["invalid", "no_mx"],
    ]);
    expect(people.map((person) => person.email)).toEqual([null, null, null]);
  });

  it("AC-F039-2 a resolver that cannot answer leaves the address unchecked", async () => {
    const setUp = await contactSetUp();
    dns.failing.add(setUp.domain);
    await run(setUp);
    const { emails } = await peopleOf(setUp.workspaceId, setUp.companyId);
    expect(new Set(emails.map((email) => email.status))).toEqual(new Set(["unchecked"]));
  });

  it("AC-F039-2 one address on the page makes a weak pattern: an address made from it is risky", async () => {
    const team = `<html><body><h3>Priya Shah</h3><p>Founder</p><a href="mailto:priya@DOMAIN">Mail</a>
<h3>Lena Fischer</h3><p>Finance Manager</p></body></html>`;
    const setUp = await contactSetUp({ team });
    await run(setUp);
    const { emails } = await peopleOf(setUp.workspaceId, setUp.companyId);
    expect(emails.find((email) => email.address === `lena@${setUp.domain}`)).toMatchObject({
      source: "pattern",
      status: "risky",
      reason: "pattern_weak",
      checks: { pattern: "weak" },
    });
  });

  it("AC-F039-2 the outside finder and verifier run only once turned on with the workspace's own key", async () => {
    const team = `<html><body><h3>Priya Shah</h3><p>Founder</p></body></html>`;
    // Turned on but no key: nothing outside is asked; no pattern, so no address.
    const onOnly = await contactSetUp({ team });
    await contactSettings(onOnly.workspaceId, { finders: ["hunter"], verifiers: ["zerobounce"] });
    hunter.know(onOnly.domain, "Priya Shah", `p.shah@${onOnly.domain}`, 92);
    await run(onOnly);
    expect(hunter.requested).toEqual([]);
    expect((await peopleOf(onOnly.workspaceId, onOnly.companyId)).emails).toEqual([]);
    // A key but not turned on: still nothing.
    const keyOnly = await contactSetUp({ team });
    await providerKey(keyOnly.workspaceId, HUNTER_API_KEY_SECRET, FAKE_HUNTER_KEY);
    await run(keyOnly);
    expect(hunter.requested).toEqual([]);
    // Both: the finder names the address and the verifier's verdict decides.
    const ready = await contactSetUp({ team });
    await contactSettings(ready.workspaceId, { finders: ["hunter"], verifiers: ["zerobounce"] });
    await providerKey(ready.workspaceId, HUNTER_API_KEY_SECRET, FAKE_HUNTER_KEY);
    await providerKey(ready.workspaceId, ZEROBOUNCE_API_KEY_SECRET, FAKE_ZEROBOUNCE_KEY);
    hunter.know(ready.domain, "Priya Shah", `p.shah@${ready.domain}`, 92);
    zeroBounce.statuses.set(`p.shah@${ready.domain}`, "catch-all");
    await run(ready);
    const { people, emails } = await peopleOf(ready.workspaceId, ready.companyId);
    expect(emails).toMatchObject([
      {
        address: `p.shah@${ready.domain}`,
        source: "finder",
        sourceDetail: "hunter",
        status: "risky",
        reason: "verifier_risky",
        checks: {
          mx: "found",
          pattern: "none",
          verifier: { provider: "zerobounce", verdict: "risky", detail: "catch-all" },
        },
      },
    ]);
    expect(people[0]?.email).toBe(`p.shah@${ready.domain}`);
    expect(hunter.searches).toEqual([
      { domain: ready.domain, first_name: "Priya", last_name: "Shah" },
    ]);
  });

  it("AC-F039-2 a verifier that cannot answer leaves the built-in verdict", async () => {
    const setUp = await contactSetUp();
    await contactSettings(setUp.workspaceId, { verifiers: ["zerobounce"] });
    await providerKey(setUp.workspaceId, ZEROBOUNCE_API_KEY_SECRET, FAKE_ZEROBOUNCE_KEY);
    zeroBounce.offline = true;
    try {
      await run(setUp);
    } finally {
      zeroBounce.offline = false;
    }
    const { emails } = await peopleOf(setUp.workspaceId, setUp.companyId);
    expect(emails[0]).toMatchObject({
      status: "valid",
      checks: { verifier: { provider: "zerobounce", verdict: "unavailable" } },
    });
  });

  it("AC-F039-4 a known address is checked with its source and date, and checked again after REVERIFY_EMAIL_AFTER_DAYS", async () => {
    const setUp = await contactSetUp({ team: "<html><body><p>No one here.</p></body></html>" });
    await knownPerson(setUp.workspaceId, setUp.companyId, {
      name: "Ana Lima",
      email: `ana@${setUp.domain}`,
    });
    await run(setUp);
    const first = (await peopleOf(setUp.workspaceId, setUp.companyId)).emails[0];
    expect(first).toMatchObject({
      source: "import",
      sourceDetail: null,
      status: "valid",
      reason: "imported",
      checkedAt: clock.now(),
      foundAt: clock.now(),
    });
    // A run within REVERIFY_EMAIL_AFTER_DAYS leaves the check as it was.
    clock.advance((REVERIFY_EMAIL_AFTER_DAYS - 1) * MS_PER_DAY);
    dns.remove(setUp.domain, "MX");
    await run(setUp);
    expect((await peopleOf(setUp.workspaceId, setUp.companyId)).emails[0]).toMatchObject({
      status: "valid",
      checkedAt: first?.checkedAt,
    });
    // After it, the address is checked again and its new result kept with the same source.
    clock.advance(MS_PER_DAY);
    await run(setUp);
    expect((await peopleOf(setUp.workspaceId, setUp.companyId)).emails[0]).toMatchObject({
      source: "import",
      status: "invalid",
      reason: "no_mx",
      checkedAt: clock.now(),
      foundAt: first?.foundAt,
    });
  });

  it("AC-F039-1 a company already holding MAX_CONTACTS_PER_COMPANY people gets no one new; known names are not added twice", async () => {
    const setUp = await contactSetUp();
    await run(setUp);
    await run(setUp);
    const { people } = await peopleOf(setUp.workspaceId, setUp.companyId);
    expect(people).toHaveLength(MAX_CONTACTS_PER_COMPANY);
  });

  it("AC-F039-1 a company fit scoring rejected is not looked at for people", async () => {
    const setUp = await contactSetUp({ employees: 8 });
    await run(setUp);
    expect((await peopleOf(setUp.workspaceId, setUp.companyId)).people).toEqual([]);
    expect(dns.asked).toEqual([]);
  });
});
