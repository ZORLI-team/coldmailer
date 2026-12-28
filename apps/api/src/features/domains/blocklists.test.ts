// CR-252: the daily blocklist check, against the fake resolver. A listing
// warns and never stops sends, and a list that does not answer properly is
// "unknown", never "clear".
import { describe, expect, it } from "vitest";
import { checkBlocklists } from "./dns/blocklists.ts";
import { dohResolver } from "./dns/doh.ts";
import { nordspamAnswers } from "./fixtures/fake-dns.ts";
import {
  dns,
  member,
  passingGoogleDomain,
  provisionedWorkspace,
  send,
  uniqueDomain,
  useDomainsApi,
  type DomainJson,
} from "./fixtures/domains-api.ts";

useDomainsApi();

const DOMAIN = "outreach.example";
const check = async () => {
  const resolver = dohResolver({ url: "https://dns.example/dns-query", fetch: dns.fetch });
  return (await checkBlocklists(resolver, DOMAIN))[0]?.status;
};

describe("blocklists", () => {
  it("CR-252 says whether NordSpam names the domain", async () => {
    nordspamAnswers(dns);
    expect(await check()).toBe("clear");
    nordspamAnswers(dns, DOMAIN);
    expect(await check()).toBe("listed");
  });

  it("CR-252 a list that is silent, refuses or lists everything is unknown", async () => {
    expect(await check()).toBe("unknown");
    nordspamAnswers(dns, DOMAIN, "invalid");
    expect(await check()).toBe("unknown");
    dns.reset();
    nordspamAnswers(dns);
    dns.set(`${DOMAIN}.dbl.nordspam.com`, "A", ["127.255.255.254"]);
    expect(await check()).toBe("unknown");
    dns.failing.add(`${DOMAIN}.dbl.nordspam.com`);
    expect(await check()).toBe("unknown");
  });

  it("CR-252 a listed domain is shown with its checks and may still send", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const domain = uniqueDomain();
    passingGoogleDomain(dns, domain);
    nordspamAnswers(dns, domain);
    const response = await send("POST", "/v1/domains", member(workspaceId), { domain });
    expect((await response.json<{ domain: DomainJson }>()).domain).toMatchObject({
      status: "passing",
      sendsPaused: false,
      blocklists: [{ list: "nordspam", status: "listed" }],
    });
  });
});
