// T-028: SPF and DMARC records written through the workspace's own
// Cloudflare token (AC-F022-4), against a fake Cloudflare API whose writes
// the fake resolver then answers. Fake tokens only.
import { describe, expect, it } from "vitest";
import { errorOf } from "../../http/fixtures/http.ts";
import {
  call,
  dns,
  domainRowsOf,
  mailboxAt,
  member,
  passingGoogleDomain,
  provisionedWorkspace,
  send,
  uniqueDomain,
  useDomainsApi,
  vault,
  type As,
  type DomainJson,
} from "./fixtures/domains-api.ts";

useDomainsApi();

const TOKEN = "fake-cloudflare-token-for-domain-tests-7f3a";

async function domainWithoutSpfAndDmarc(as: As, domain: string) {
  passingGoogleDomain(dns, domain);
  dns.set(domain, "TXT", ["google-site-verification=fake"]);
  dns.remove(`_dmarc.${domain}`, "TXT");
  const response = await send("POST", "/v1/domains", as, { domain });
  expect(response.status).toBe(201);
  return (await response.json<{ domain: DomainJson }>()).domain;
}

function saveToken(as: As, token = TOKEN) {
  return send("PUT", "/v1/domains/cloudflare-token", as, { token });
}

describe("Cloudflare DNS writes", () => {
  it("AC-F022-4 with a Cloudflare token, the missing SPF and DMARC records are written and the domain checked again", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const domain = uniqueDomain();
    await mailboxAt(workspaceId, `sam@${domain}`, "google");
    const before = await domainWithoutSpfAndDmarc(as, domain);
    expect(
      before.records.map((record) => [record.kind, record.status, record.fix?.writable ?? null]),
    ).toEqual([
      ["mx", "pass", null],
      ["spf", "missing", true],
      ["dkim", "pass", null],
      ["dmarc", "missing", true],
    ]);
    expect(before.records[1]?.fix?.value).toBe("v=spf1 include:_spf.google.com ~all");
    dns.cloudflare.tokens.add(TOKEN);
    dns.cloudflare.zones.push({ id: "zone-1", name: domain });
    const saved = await saveToken(as);
    expect(saved.status).toBe(200);
    expect(await saved.json()).toEqual({ connected: true, masked: "••••7f3a" });
    const write = await send("POST", `/v1/domains/${before.id}/records`, as, {
      records: ["spf", "dmarc"],
    });
    expect(write.status).toBe(200);
    const answer = await write.json<{ domain: DomainJson; outcomes: unknown[] }>();
    expect(answer.outcomes).toEqual([
      { record: "spf", result: "written" },
      { record: "dmarc", result: "written" },
    ]);
    expect(answer.domain).toMatchObject({ status: "passing", sendsPaused: false });
    expect(dns.cloudflare.records).toEqual([
      {
        zoneId: "zone-1",
        type: "TXT",
        name: domain,
        content: '"v=spf1 include:_spf.google.com ~all"',
      },
      {
        zoneId: "zone-1",
        type: "TXT",
        name: `_dmarc.${domain}`,
        content: `"v=DMARC1; p=none; rua=mailto:sam@${domain}"`,
      },
    ]);
    const events = (await domainRowsOf(workspaceId)).events;
    expect(events.at(-1)?.payload).toMatchObject({ trigger: "records_written", status: "passing" });
    expect([...dns.hosts].sort()).toEqual(["api.cloudflare.com", "cloudflare-dns.com"]);
  });

  it("AC-F022-4 the token is tested before it is saved, kept in the vault, and never answered back", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const refused = await saveToken(as, "fake-token-cloudflare-refuses");
    expect(refused.status).toBe(422);
    expect((await errorOf(refused)).code).toBe("domain.cloudflare_refused");
    const listed = await call("/v1/domains", as);
    const { cloudflare } = await listed.json<{ cloudflare: unknown }>();
    expect(cloudflare).toEqual({ connected: false, masked: null });
    dns.cloudflare.down = true;
    expect((await saveToken(as)).status).toBe(502);
    dns.cloudflare.down = false;
    dns.cloudflare.tokens.add(TOKEN);
    expect((await saveToken({ ...as, stale: true })).status).toBe(403);
    expect((await saveToken({ ...as, deny: "settings.update" })).status).toBe(403);
    const saved = await saveToken(as);
    expect(await saved.clone().text()).not.toContain(TOKEN);
    const list = await (await call("/v1/domains", as)).text();
    expect(list).not.toContain(TOKEN);
    expect(list).toContain('"connected":true');
    const secret = await vault().forWorkspace(workspaceId).get("domains.cloudflare_token");
    expect(secret.reveal()).toBe(TOKEN);
    expect(JSON.stringify(await domainRowsOf(workspaceId))).not.toContain(TOKEN);
    const forgotten = await send("DELETE", "/v1/domains/cloudflare-token", as);
    expect(await forgotten.json()).toEqual({ connected: false, masked: null });
    expect((await send("DELETE", "/v1/domains/cloudflare-token", as)).status).toBe(200);
  });

  it("AC-F022-4 only missing records are written, never doubled; without a token, a zone or a known SPF nothing is", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const parent = uniqueDomain();
    const domain = `mail.${parent}`;
    await mailboxAt(workspaceId, `sam@${domain}`, "smtp");
    const view = await domainWithoutSpfAndDmarc(as, domain);
    const write = (records: string[]) =>
      send("POST", `/v1/domains/${view.id}/records`, as, { records });
    const noToken = await write(["dmarc"]);
    expect(noToken.status).toBe(409);
    expect((await errorOf(noToken)).code).toBe("domain.cloudflare_not_connected");
    dns.cloudflare.tokens.add(TOKEN);
    await saveToken(as);
    const noZone = await write(["dmarc"]);
    expect((await errorOf(noZone)).code).toBe("domain.zone_not_found");
    // The zone is the parent of a subdomain; SPF depends on a provider an SMTP mailbox does not name.
    dns.cloudflare.zones.push({ id: "zone-2", name: parent });
    const spf = await write(["spf"]);
    expect(spf.status).toBe(422);
    expect((await errorOf(spf)).code).toBe("domain.spf_unknown");
    // A DMARC record made at Cloudflare since the last check is left as it is.
    dns.cloudflare.records.push({
      zoneId: "zone-2",
      type: "TXT",
      name: `_dmarc.${domain}`,
      content: '"v=DMARC1; p=reject"',
    });
    const present = await write(["dmarc"]);
    expect(await present.json()).toMatchObject({
      outcomes: [{ record: "dmarc", result: "present" }],
    });
    expect(dns.cloudflare.records).toHaveLength(1);
    const passing = uniqueDomain();
    passingGoogleDomain(dns, passing);
    const added = await (
      await send("POST", "/v1/domains", as, { domain: passing })
    ).json<{ domain: DomainJson }>();
    const notMissing = await send("POST", `/v1/domains/${added.domain.id}/records`, as, {
      records: ["dmarc"],
    });
    expect((await errorOf(notMissing)).code).toBe("domain.record_not_missing");
  });
});
