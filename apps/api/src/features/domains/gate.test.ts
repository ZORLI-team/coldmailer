// T-028: the main domain kept out of cold campaigns (AC-F022-3), the
// mailboxes allowed per domain, and the settings sections, on local D1
// with the fake resolver.
import { createLogger } from "@ce/core/logger";
import { newId, type Id } from "@ce/core/ids";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { createEventRuntime } from "../../events/runtime.ts";
import { errorOf } from "../../http/fixtures/http.ts";
import {
  call,
  clock,
  db,
  dns,
  mailboxAt,
  member,
  passingGoogleDomain,
  provisionedWorkspace,
  send,
  uniqueDomain,
  useDomainsApi,
  type As,
  type DomainJson,
} from "./fixtures/domains-api.ts";
import { sendingAllowed, type SendPurpose } from "./gate.ts";
import { domainSettings } from "./settings.ts";

useDomainsApi();

const settingsOf = () =>
  domainSettings(
    createEventRuntime(env, { now: () => clock.now() }),
    createLogger({ correlationId: newId("cor"), sink: () => undefined }),
  );

async function decision(
  workspaceId: Id<"ws">,
  mailboxId: Id<"mbx">,
  address: string,
  purpose: SendPurpose,
) {
  const mainDomain = await settingsOf().mainDomain(workspaceId);
  return sendingAllowed(db(), { workspaceId, mailboxId, address, purpose, mainDomain }).then(
    () => "allowed",
    (error: unknown) => (error as { code: string }).code,
  );
}

async function passingDomain(as: As, domain: string) {
  passingGoogleDomain(dns, domain);
  const response = await send("POST", "/v1/domains", as, { domain });
  expect(response.status).toBe(201);
  return (await response.json<{ domain: DomainJson }>()).domain;
}

function setMainDomain(as: As, mainDomain: string | null, version: number) {
  return send("PUT", "/v1/settings/sending_domains", as, { value: { mainDomain }, version });
}

describe("the main domain and the per-domain limit", () => {
  it("AC-F022-3 the workspace's main domain is blocked for cold campaigns; replies still go", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const main = uniqueDomain("brightside");
    const outreach = uniqueDomain("trybrightside");
    const founder = await mailboxAt(workspaceId, `fran@${main}`);
    const sender = await mailboxAt(workspaceId, `sam@${outreach}`);
    await passingDomain(as, main);
    await passingDomain(as, outreach);
    expect(await decision(workspaceId, founder, `fran@${main}`, "cold")).toBe("allowed");
    const saved = await setMainDomain(as, ` ${main.toUpperCase()}. `, 0);
    expect(saved.status).toBe(200);
    expect(await saved.json()).toMatchObject({ setting: { value: { mainDomain: main } } });
    expect(await decision(workspaceId, founder, `fran@${main}`, "cold")).toBe(
      "domain.main_domain_blocked",
    );
    expect(await decision(workspaceId, founder, `fran@${main}`, "reply")).toBe("allowed");
    expect(await decision(workspaceId, sender, `sam@${outreach}`, "cold")).toBe("allowed");
    const list = await (
      await call("/v1/domains", as)
    ).json<{ items: DomainJson[]; mainDomain: string }>();
    expect(list.mainDomain).toBe(main);
    expect(list.items.map((item) => [item.domain, item.main])).toEqual(
      [
        [main, true],
        [outreach, false],
      ].sort(([a], [b]) => String(a).localeCompare(String(b))),
    );
    const bad = await setMainDomain(as, "not a domain", 1);
    expect(bad.status).toBe(400);
  });

  it("T-028 only the first MAX_MAILBOXES_PER_DOMAIN mailboxes of a domain send cold email", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const domain = uniqueDomain();
    const ids: Id<"mbx">[] = [];
    for (const name of ["a", "b", "c", "d"])
      ids.push(await mailboxAt(workspaceId, `${name}@${domain}`));
    const view = await passingDomain(as, domain);
    expect(view.mailboxes).toEqual({
      addresses: ["a", "b", "c", "d"].map((name) => `${name}@${domain}`),
      max: 3,
    });
    const decisions = await Promise.all(
      ["a", "b", "c", "d"].map((name, index) =>
        decision(workspaceId, ids[index] as Id<"mbx">, `${name}@${domain}`, "cold"),
      ),
    );
    expect(decisions).toEqual(["allowed", "allowed", "allowed", "domain.too_many_mailboxes"]);
    expect(await decision(workspaceId, ids[3] as Id<"mbx">, `d@${domain}`, "reply")).toBe(
      "allowed",
    );
  });

  it("T-028 the DNS resolver is an instance setting: https, or http only on this machine", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = { ...member(workspaceId) };
    const put = (url: string, version: number) =>
      send("PUT", "/v1/settings/dns_resolver/instance", as, { value: { url }, version });
    expect(await settingsOf().resolverUrl()).toBe("https://cloudflare-dns.com/dns-query");
    for (const url of ["http://dns.example/dns-query", "ftp://dns.example", "dns.google"]) {
      const refused = await put(url, 0);
      expect(refused.status, url).toBe(400);
      expect((await errorOf(refused)).code).toBe("validation.invalid_input");
    }
    expect((await put("http://127.0.0.1:8053/dns-query", 0)).status).toBe(200);
    expect(await settingsOf().resolverUrl()).toBe("http://127.0.0.1:8053/dns-query");
    expect((await put("https://cloudflare-dns.com/dns-query", 1)).status).toBe(200);
  });
});
