// T-089 (CR-112): the mailbox and sending-domain tools through the MCP
// endpoint, as the granting person: a Google or Microsoft mailbox is started
// by the agent and finished by the person on the provider's page; SMTP and
// IMAP are a link to the app's form and no tool takes a password; sending
// domains are added and checked with DNS lookups only (the fake resolver).
// Against the fake BuildBase; fake values only, nothing is sent.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createFakeDns, passingGoogleDomain } from "../../features/domains/fixtures/fake-dns.ts";
import { setDomainsFetch } from "../../features/domains/network.ts";
import { providerApp } from "../../features/mailboxes/fixtures/mailboxes-api.ts";
import { useWebhooksApi } from "../../http/routes/webhooks/buildbase/fixtures/webhooks-api.ts";
import { callTool } from "../fixtures/mcp.ts";
import { answered, APP, outreachTeam, refusal } from "../fixtures/outreach.ts";

const api = useWebhooksApi();
const dns = createFakeDns();
let previousFetch: Parameters<typeof setDomainsFetch>[0] | undefined;
beforeAll(() => {
  previousFetch = setDomainsFetch(dns.fetch);
});
afterAll(() => {
  if (previousFetch !== undefined) setDomainsFetch(previousFetch);
});

describe("mailboxes over MCP", () => {
  it("T-089 start_mailbox_connection answers the provider's sign-in page for the person to open, returning to the app", async () => {
    const t = await outreachTeam(api);
    const app = await providerApp(t.workspaceId, "google");
    const options = await answered(api, t.memberToken, "get_mailbox_connect_options", {});
    expect(JSON.stringify(options["apps"])).toContain(app.id);

    const started = await answered(api, t.memberToken, "start_mailbox_connection", {
      providerAppId: app.id,
      visibility: "personal",
    });
    const page = new URL(String(started["authorizationUrl"]));
    expect(page.searchParams.get("client_id")).toBe(app.clientId);
    expect(page.searchParams.get("state")).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(started["app_url"]).toBe(`${APP}/mailboxes/connect`);
    expect(started["needsPerson"]).toEqual(expect.any(String));
    // Nothing secret travels to the agent.
    expect(JSON.stringify(started)).not.toMatch(/secret|password|code_verifier/i);
  });

  it("CL-SEC-01 T-089 start_mailbox_connection needs mailboxes.connect and a provider app the workspace may use", async () => {
    const t = await outreachTeam(api);
    const other = await outreachTeam(api);
    const theirs = await providerApp(other.workspaceId, "microsoft");
    const refused = await callTool(api, t.memberToken, "start_mailbox_connection", {
      providerAppId: theirs.id,
      visibility: "shared",
    });
    expect(refusal(refused).code).toBe("not_found");
  });

  it("T-089 get_smtp_connect_link answers the app's form; it takes no password and changes nothing", async () => {
    const t = await outreachTeam(api);
    const link = await answered(api, t.memberToken, "get_smtp_connect_link", {});
    expect(link["app_url"]).toBe(`${APP}/mailboxes/connect`);
    // A password is not an input the tool knows.
    const sneaky = await callTool(api, t.memberToken, "get_smtp_connect_link", {
      password: "fake-password",
    });
    expect(JSON.stringify(sneaky.structuredContent ?? {})).not.toContain("fake-password");
    const listed = await answered(api, t.memberToken, "list_mailboxes", {});
    expect(listed["items"]).toEqual([]);
  });

  it("T-089 get_mailbox_health reads every mailbox's health the person may see", async () => {
    const t = await outreachTeam(api);
    const health = await answered(api, t.memberToken, "get_mailbox_health", {});
    expect(health["items"]).toEqual([]);
    expect(health["app_url"]).toBe(`${APP}/mailboxes`);
  });
});

describe("sending domains over MCP", () => {
  it("T-089 add_domain adds a domain and checks it with DNS lookups; check_domain checks again", async () => {
    const t = await outreachTeam(api);
    const domain = `outreach-${crypto.randomUUID().slice(0, 8)}.example`;
    const added = await answered(api, t.ownerToken, "add_domain", { domain });
    expect(added["app_url"]).toBe(`${APP}/mailboxes/domains`);
    expect(JSON.stringify(added)).toContain(domain);
    const listed = await answered(api, t.ownerToken, "list_domains", {});
    const row = (listed["items"] as { id: string; domain: string; status: string }[]).find(
      (item) => item.domain === domain,
    );
    expect(row?.status).toBe("failing");

    passingGoogleDomain(dns, domain);
    const checked = await answered(api, t.ownerToken, "check_domain", {
      domainId: row?.id,
      dkimSelector: "google",
    });
    expect(checked["app_url"]).toBe(`${APP}/mailboxes/domains`);
    expect(JSON.stringify(checked)).toContain('"status":"passing"');
    const again = await answered(api, t.ownerToken, "check_domain", { domainId: row?.id });
    expect(JSON.stringify(again)).toContain('"status":"passing"');
  });

  it("CL-SEC-01 T-089 adding a domain needs settings.update, as in the app", async () => {
    const t = await outreachTeam(api);
    const refused = await callTool(api, t.memberToken, "add_domain", { domain: "nope.example" });
    expect(refusal(refused).code).toBe("forbidden");
  });
});
