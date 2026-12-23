// T-028: sending domains through `/v1/domains` on local D1, with the fake
// resolver: added and checked at once, checked on demand, and the send gate
// that keeps a failing domain's mailboxes from sending (AC-F022-1,
// AC-F022-2). No real resolver is asked.
import { getEvent } from "@ce/core/events";
import type { Id } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import { errorOf } from "../../http/fixtures/http.ts";
import {
  call,
  checked,
  clock,
  db,
  dns,
  domainRowsOf,
  mailboxAt,
  member,
  passingGoogleDomain,
  provisionedWorkspace,
  send,
  uniqueDomain,
  useDomainsApi,
  type DomainJson,
} from "./fixtures/domains-api.ts";
import { sendingAllowed } from "./gate.ts";

useDomainsApi();

async function add(as: Parameters<typeof send>[2], domain: string, extra: object = {}) {
  const response = await send("POST", "/v1/domains", as, { domain, ...extra });
  return {
    response,
    body: response.status === 201 ? (await response.json<{ domain: DomainJson }>()).domain : null,
  };
}

function allowed(
  workspaceId: Id<"ws">,
  mailboxId: Id<"mbx">,
  address: string,
  purpose: "cold" | "reply" = "cold",
) {
  return sendingAllowed(db(), { workspaceId, mailboxId, address, purpose, mainDomain: null }).then(
    () => "allowed",
    (error: unknown) => (error as { code: string }).code,
  );
}

describe("sending domains", () => {
  it("AC-F022-1 a domain cannot send until MX, SPF, DKIM and DMARC all pass", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const domain = uniqueDomain();
    const address = `sam@${domain}`;
    const mailboxId = await mailboxAt(workspaceId, address, "google");
    expect(await allowed(workspaceId, mailboxId, address)).toBe("domain.not_added");
    passingGoogleDomain(dns, domain);
    dns.remove(`_dmarc.${domain}`, "TXT");
    const { response, body } = await add(as, domain);
    expect(response.status).toBe(201);
    expect(body).toMatchObject({ domain, status: "failing", sendsPaused: true, main: false });
    expect(body?.records.map((record) => [record.kind, record.status])).toEqual([
      ["mx", "pass"],
      ["spf", "pass"],
      ["dkim", "pass"],
      ["dmarc", "missing"],
    ]);
    // The story: the admin sees exactly which record is missing, and copies it.
    expect(body?.records[3]?.fix).toEqual({
      type: "TXT",
      host: `_dmarc.${domain}`,
      value: `v=DMARC1; p=none; rua=mailto:${address}`,
      writable: true,
    });
    expect(await allowed(workspaceId, mailboxId, address)).toBe("domain.checks_failing");
    expect(await allowed(workspaceId, mailboxId, address, "reply")).toBe("domain.checks_failing");
    dns.set(`_dmarc.${domain}`, "TXT", ["v=DMARC1; p=none"]);
    const again = await send("POST", `/v1/domains/${String(body?.id)}/check`, as);
    expect(again.status).toBe(200);
    expect((await again.json<{ domain: DomainJson }>()).domain).toMatchObject({
      status: "passing",
      sendsPaused: false,
    });
    expect(await allowed(workspaceId, mailboxId, address)).toBe("allowed");
  });

  it("CR-168 a DMARC record without an address for reports warns, with the record to use, and never stops sends", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const domain = uniqueDomain();
    const address = `sam@${domain}`;
    const mailboxId = await mailboxAt(workspaceId, address, "google");
    passingGoogleDomain(dns, domain);
    dns.set(`_dmarc.${domain}`, "TXT", ["v=DMARC1; p=quarantine;"]);
    const { body } = await add(as, domain);
    expect(body).toMatchObject({ status: "passing", sendsPaused: false });
    expect(body?.records[3]).toMatchObject({
      status: "pass",
      warning: "no_reports",
      fix: {
        host: `_dmarc.${domain}`,
        value: `v=DMARC1; p=quarantine; rua=mailto:${address}`,
        writable: false,
      },
    });
    expect(body?.records[0]).toMatchObject({ warning: null, fix: null });
    expect(await allowed(workspaceId, mailboxId, address)).toBe("allowed");

    // A subdomain passes on its parent's record: that is the one to change.
    const sub = `mail.${domain}`;
    passingGoogleDomain(dns, sub);
    dns.remove(`_dmarc.${sub}`, "TXT");
    expect((await add(as, sub)).body?.records[3]).toMatchObject({
      warning: "no_reports",
      fix: { host: `_dmarc.${domain}`, value: null },
    });
  });

  it("AC-F022-2 checks run on add and on demand; a failure pauses the domain's mailboxes and names them for their owners", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const domain = uniqueDomain();
    const first = await mailboxAt(workspaceId, `sam@${domain}`, "google");
    const second = await mailboxAt(workspaceId, `alex@${domain}`, "google");
    await mailboxAt(workspaceId, `sam@${uniqueDomain("other")}`, "google");
    passingGoogleDomain(dns, domain);
    const { body } = await add(as, domain);
    expect(body).toMatchObject({
      status: "passing",
      mailboxes: { addresses: [`sam@${domain}`, `alex@${domain}`], max: 3 },
    });
    dns.remove(`google._domainkey.${domain}`, "TXT");
    clock.advance(1000);
    const failing = await send("POST", `/v1/domains/${String(body?.id)}/check`, as);
    expect((await failing.json<{ domain: DomainJson }>()).domain.status).toBe("failing");
    expect(await allowed(workspaceId, first, `sam@${domain}`)).toBe("domain.checks_failing");
    // Checked again while still failing: no second `domain.failed`.
    await send("POST", `/v1/domains/${String(body?.id)}/check`, as);
    const { events, domains } = await domainRowsOf(workspaceId);
    expect(
      events.map((event) => [event.type, (event.payload as { trigger?: string }).trigger ?? null]),
    ).toEqual([
      ["domain.checked", "added"],
      ["domain.checked", "on_demand"],
      ["domain.failed", null],
      ["domain.checked", "on_demand"],
    ]);
    const failed = events.find((event) => event.type === "domain.failed");
    expect(failed?.payload).toEqual({
      domainId: body?.id,
      failed: ["dkim"],
      mailboxIds: [first, second],
    });
    expect(failed?.subject).toBe(`domain:${String(body?.id)}`);
    expect(getEvent("domain.failed", 1).topic).toBe("send");
    expect(domains[0]?.failingSince).not.toBeNull();
    expect(checked).toContain("settings.update");
  });

  it("T-028 lists the workspace's domains, suggests its mailboxes' domains, and keeps workspaces apart", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const other = await provisionedWorkspace();
    const as = member(workspaceId);
    const added = uniqueDomain("a");
    const suggested = uniqueDomain("b");
    await mailboxAt(workspaceId, `sam@${suggested}`, "smtp");
    const { body } = await add(as, added);
    expect(body?.status).toBe("failing");
    const list = await call("/v1/domains", as);
    expect(list.status).toBe(200);
    expect(await list.json()).toMatchObject({
      items: [{ domain: added }],
      suggestions: [suggested],
      mainDomain: null,
      cloudflare: { connected: false, masked: null },
    });
    expect(checked.at(-1)).toBe("settings.read");
    const outsider = member(other.workspaceId);
    expect((await call("/v1/domains", outsider)).status).toBe(200);
    expect(await (await call("/v1/domains", outsider)).json()).toMatchObject({ items: [] });
    expect((await send("POST", `/v1/domains/${String(body?.id)}/check`, outsider)).status).toBe(
      404,
    );
    expect((await send("DELETE", `/v1/domains/${String(body?.id)}`, outsider)).status).toBe(404);
  });

  it("T-028 refuses what is not a domain, a domain added twice, and members without the permission", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    for (const bad of ["sam@trybrightside.example", "localhost", "https://x.example/"]) {
      const { response } = await add(as, bad);
      expect(response.status, bad).toBe(400);
      expect((await errorOf(response)).code).toBe("domain.invalid");
    }
    const domain = uniqueDomain();
    expect((await add(as, domain.toUpperCase())).response.status).toBe(201);
    const twice = await add(as, `${domain}.`);
    expect(twice.response.status).toBe(409);
    expect((await errorOf(twice.response)).code).toBe("domain.already_added");
    const denied = await add({ ...as, deny: "settings.update" }, uniqueDomain());
    expect(denied.response.status).toBe(403);
    expect((await call("/v1/domains", { ...as, deny: "settings.read" })).status).toBe(403);
    expect((await call("/v1/domains", null)).status).toBe(400);
  });

  it("T-028 names the DKIM selector to check, and removing a domain takes it off the schedule", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const domain = uniqueDomain();
    passingGoogleDomain(dns, domain);
    dns.remove(`google._domainkey.${domain}`, "TXT");
    dns.set(`s2024._domainkey.${domain}`, "TXT", ["v=DKIM1; p=MIGfMA0fake"]);
    const { body } = await add(as, domain);
    expect(body?.status).toBe("failing");
    expect(body?.records[2]?.fix).toMatchObject({
      host: `google._domainkey.${domain}`,
      value: null,
    });
    const named = await send("PATCH", `/v1/domains/${String(body?.id)}`, as, {
      dkimSelector: "S2024",
    });
    expect(named.status).toBe(200);
    expect((await named.json<{ domain: DomainJson }>()).domain).toMatchObject({
      status: "passing",
      records: [{}, {}, { kind: "dkim", status: "pass", selector: "s2024" }, {}],
    });
    expect(
      (await send("PATCH", `/v1/domains/${String(body?.id)}`, as, { dkimSelector: "bad selector" }))
        .status,
    ).toBe(400);
    expect((await domainRowsOf(workspaceId)).schedule).toHaveLength(1);
    const removed = await send("DELETE", `/v1/domains/${String(body?.id)}`, as);
    expect(removed.status).toBe(200);
    expect(await removed.json()).toEqual({ removed: { id: body?.id } });
    const rows = await domainRowsOf(workspaceId);
    expect(rows.domains).toEqual([]);
    expect(rows.schedule).toEqual([]);
  });
});
