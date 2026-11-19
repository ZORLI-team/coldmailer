// T-008: the OpenAPI document is generated from the routes' zod schemas and
// the committed apps/api/openapi.json must match it (AC-F007-2).
import { describe, expect, it } from "vitest";
import committed from "../../../openapi.json";
import app from "../../index.ts";
import { get } from "../fixtures/http.ts";
import { buildOpenApiDocument } from "./document.ts";

const REGENERATE = "node apps/api/src/http/openapi/write-openapi.js";

describe("the OpenAPI document", () => {
  it(`AC-F007-2 the committed openapi.json is current (if this fails, run: ${REGENERATE})`, () => {
    expect(JSON.parse(JSON.stringify(buildOpenApiDocument(app)))).toEqual(committed);
  });

  it("AC-F007-2 is generated from the routes' zod schemas", () => {
    const document = buildOpenApiDocument(app);
    expect(document.openapi).toBe("3.1.0");
    expect(Object.keys(document.paths ?? {}).sort()).toEqual([
      "/config.json",
      "/health",
      "/openapi.json",
      "/v1/auth/session",
      "/v1/auth/signout",
      "/v1/auth/verify",
      "/v1/campaigns",
      "/v1/campaigns/directory",
      "/v1/campaigns/do-not-contact",
      "/v1/campaigns/do-not-contact/import",
      "/v1/campaigns/do-not-contact/{domain}",
      "/v1/campaigns/{id}",
      "/v1/campaigns/{id}/archive",
      "/v1/campaigns/{id}/enrollments",
      "/v1/campaigns/{id}/launch",
      "/v1/campaigns/{id}/pause",
      "/v1/campaigns/{id}/resume",
      "/v1/companies",
      "/v1/companies/{id}",
      "/v1/contacts/emails",
      "/v1/contacts/providers",
      "/v1/contacts/providers/{provider}/key",
      "/v1/dead-letters",
      "/v1/dead-letters/{id}/replay",
      "/v1/discovery",
      "/v1/discovery/{provider}/key",
      "/v1/discovery/{provider}/search",
      "/v1/domains",
      "/v1/domains/cloudflare-token",
      "/v1/domains/{id}",
      "/v1/domains/{id}/check",
      "/v1/domains/{id}/records",
      "/v1/drafts",
      "/v1/drafts/waiting",
      "/v1/drafts/{id}",
      "/v1/drafts/{id}/approve",
      "/v1/drafts/{id}/body",
      "/v1/drafts/{id}/discard",
      "/v1/drafts/{id}/rewrite",
      "/v1/drafts/{id}/undo",
      "/v1/drafts/{id}/versions",
      "/v1/enrollments/{id}/stop",
      "/v1/events",
      "/v1/events/{id}",
      "/v1/fit/rejected",
      "/v1/fit/{companyId}",
      "/v1/fit/{companyId}/move-back",
      "/v1/imports",
      "/v1/imports/preview",
      "/v1/imports/{id}",
      "/v1/live/tickets",
      "/v1/mailboxes",
      "/v1/mailboxes/connect-options",
      "/v1/mailboxes/health",
      "/v1/mailboxes/oauth/start",
      "/v1/mailboxes/smtp",
      "/v1/mailboxes/{id}",
      "/v1/mailboxes/{id}/resume",
      "/v1/models",
      "/v1/models/instance/keys/{provider}",
      "/v1/models/instance/profiles",
      "/v1/models/keys/{provider}",
      "/v1/models/profiles",
      "/v1/notifications/slack",
      "/v1/offers",
      "/v1/offers/draft",
      "/v1/offers/{id}",
      "/v1/offers/{id}/answers",
      "/v1/offers/{id}/answers/{number}",
      "/v1/ownership/transfers",
      "/v1/personas",
      "/v1/personas/{id}",
      "/v1/personas/{id}/agent",
      "/v1/personas/{id}/agent/messages",
      "/v1/personas/{id}/calibration",
      "/v1/personas/{id}/calibration/marks/{companyId}",
      "/v1/personas/{id}/proposals/apply",
      "/v1/personas/{id}/proposals/dismiss",
      "/v1/provider-apps",
      "/v1/provider-apps/instance",
      "/v1/provider-apps/instance/{id}",
      "/v1/provider-apps/{id}",
      "/v1/provisioning/backfill",
      "/v1/resources",
      "/v1/resources/{type}/{id}/scope",
      "/v1/results",
      "/v1/results/threads",
      "/v1/review",
      "/v1/review/{contactId}",
      "/v1/review/{contactId}/approve",
      "/v1/review/{contactId}/reject",
      "/v1/saved-views",
      "/v1/saved-views/{name}",
      "/v1/search",
      "/v1/sends/stuck",
      "/v1/sends/{id}/settle",
      "/v1/sequences",
      "/v1/sequences/{id}",
      "/v1/sequences/{id}/enrollments",
      "/v1/settings/{section}",
      "/v1/settings/{section}/instance",
      "/v1/setup/app-origins",
      "/v1/setup/buildbase",
      "/v1/setup/status",
      "/v1/setup/verify",
      "/v1/template-library/personas",
      "/v1/template-library/personas/{id}/start",
      "/v1/template-library/sequences",
      "/v1/template-library/sequences/{id}/start",
      "/v1/threads",
      "/v1/threads/counts",
      "/v1/threads/{id}",
      "/v1/threads/{id}/intent",
      "/v1/tracking-domains",
      "/v1/tracking-domains/setup",
      "/v1/tracking-domains/{id}",
      "/v1/tracking-domains/{id}/check",
      "/v1/webhooks/buildbase",
      "/v1/webhooks/buildbase/secret",
      "/v1/webhooks/gmail/{account}/{providerAppId}",
      "/v1/webhooks/graph/{channel}",
    ]);
    expect(document.components?.schemas?.["PublicConfig"]).toMatchObject({
      type: "object",
      required: ["apiBaseUrl", "buildbase"],
      additionalProperties: false,
    });
  });

  it("AC-F007-2 GET /openapi.json serves the same document", async () => {
    const response = await get(app, "/openapi.json", {}, {});
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(committed);
  });
});
