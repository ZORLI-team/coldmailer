// T-064: mailboxes and tracking domains counted against the plan's limits in
// hosted mode (AC-F050-2), through the API's own routes with the fake
// BuildBase's limit claims, the scripted mail server tester and the fake
// Cloudflare API. Fake values only.
import { describe, expect, it } from "vitest";
import { errorOf } from "../../http/fixtures/http.ts";
import { smtpBody } from "../../features/mailboxes/fixtures/mailboxes-api.ts";
import {
  connectInstance,
  member,
  provisionedWorkspace,
  saas,
  send,
  uniqueHostname,
  useTrackingApi,
} from "../../features/tracking-domains/fixtures/tracking-api.ts";
import { useHostedBilling } from "./fixtures/hosted.ts";

useTrackingApi();
const hosted = useHostedBilling();

function activeClaims(slug: string) {
  return hosted()
    .fake.state.claims.filter((claim) => claim.slug === slug && claim.status === "active")
    .map((claim) => claim.resourceId);
}

describe("plan limits in hosted mode", () => {
  it("AC-F050-2 a mailbox past the plan's limit is refused; removing one gives its place back", async () => {
    const t = hosted();
    t.fake.setPlan(t.buildBaseId, { planSlug: "solo", features: {}, limits: { mailboxes: 1 } });
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const first = await send("POST", "/v1/mailboxes/smtp", as, smtpBody());
    expect(first.status).toBe(201);
    const { mailbox } = await first.json<{ mailbox: { id: string } }>();
    expect(activeClaims("mailboxes")).toEqual([mailbox.id]);

    const second = await send("POST", "/v1/mailboxes/smtp", as, smtpBody());
    expect(second.status).toBe(402);
    expect(await errorOf(second)).toMatchObject({ code: "billing.limit_reached" });
    const listed = await (await send("GET", "/v1/mailboxes", as)).json<{ items: unknown[] }>();
    expect(listed.items).toHaveLength(1);

    expect((await send("DELETE", `/v1/mailboxes/${mailbox.id}`, as)).status).toBe(200);
    expect(activeClaims("mailboxes")).toEqual([]);
    expect((await send("POST", "/v1/mailboxes/smtp", as, smtpBody())).status).toBe(201);
  });

  it("AC-F050-2 a tracking domain past the plan's limit is refused before Cloudflare is asked", async () => {
    const t = hosted();
    t.fake.setPlan(t.buildBaseId, {
      planSlug: "solo",
      features: {},
      limits: { tracking_domains: 1 },
    });
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    await connectInstance(as);
    const first = await send("POST", "/v1/tracking-domains", as, { hostname: uniqueHostname() });
    expect(first.status).toBe(201);
    const { domain } = await first.json<{ domain: { id: string } }>();
    expect(activeClaims("tracking_domains")).toEqual([domain.id]);

    const created = saas.hostnames.length;
    const second = await send("POST", "/v1/tracking-domains", as, { hostname: uniqueHostname() });
    expect(second.status).toBe(402);
    expect(await errorOf(second)).toMatchObject({ code: "billing.limit_reached" });
    expect(saas.hostnames).toHaveLength(created);

    expect((await send("DELETE", `/v1/tracking-domains/${domain.id}`, as)).status).toBe(200);
    expect(activeClaims("tracking_domains")).toEqual([]);
  });
});
