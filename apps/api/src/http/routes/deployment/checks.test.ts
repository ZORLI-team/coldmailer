// T-087: the deployment screen's read and its checks end to end on local D1,
// with first-run setup done against the fake BuildBase, real sign-in and
// guards, the webhook signing secret saved and a fake Cloudflare for SaaS
// API. The read answers every section with its secrets only masked, and each
// check tests one section without changing anything. Fake values only.
import { vaultEntries } from "@ce/db";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { createEventRuntime } from "../../../events/runtime.ts";
import { APP_ORIGIN, errorOf } from "../../fixtures/http.ts";
import {
  fromApp,
  instanceState,
  SAAS_TOKEN,
  saas,
  useDeploymentApi,
  ZONE,
  type CheckJson,
} from "./fixtures/deployment-api.ts";

const api = useDeploymentApi();
const check = (session: string, name: string, origin?: string) => api.check(session, name, origin);

describe("GET /v1/deployment", () => {
  it("T-087 answers every setup section to an instance admin, the secrets only masked", async () => {
    const { admin, member } = await api.sessions();
    const response = await api.call("/v1/deployment", admin);
    expect(response.status).toBe(200);
    const text = await response.text();
    const { config } = api.fake;
    for (const secret of [config.clientSecret, config.apiToken, config.webhookSecret])
      expect(text).not.toContain(secret);
    const body = JSON.parse(text) as Record<string, unknown>;
    expect(body).toEqual({
      vault: { status: "ok", dataKeys: "verified" },
      buildbase: {
        serverUrl: api.credentials().serverUrl,
        orgId: config.orgId,
        clientId: config.clientId,
        clientSecret: `••••${config.clientSecret.slice(-4)}`,
        apiToken: `••••${config.apiToken.slice(-4)}`,
      },
      appOrigins: expect.objectContaining({ source: "variable" }) as unknown,
      webhookSecret: {
        masked: `••••${config.webhookSecret.slice(-4)}`,
        updatedAt: expect.any(Number) as unknown,
      },
      billing: { mode: "self_host", version: 0 },
      modelGateway: { accountId: null, gatewayId: null },
      agentClient: { clientId: null, clientSecret: null },
      tracking: { configured: false, zoneName: null, cnameTarget: null, masked: null },
    });
    expect((await errorOf(await api.call("/v1/deployment", member))).code).toBe("auth.forbidden");
    expect((await api.call("/v1/deployment", null)).status).toBe(401);
  });
});

describe("POST /v1/deployment/checks/{check}", () => {
  it("T-087 each section passes its own live check on a working instance, and none changes anything", async () => {
    const { admin } = await api.sessions();
    api.workspace();
    api.workspace();
    const before = await instanceState();
    expect(await check(admin, "vault")).toMatchObject({
      status: "pass",
      details: { dataKeys: "verified" },
    });
    expect(await check(admin, "buildbase")).toMatchObject({
      status: "pass",
      details: { serverUrl: api.credentials().serverUrl },
    });
    expect(await check(admin, "api_token")).toMatchObject({
      status: "pass",
      details: { workspaces: 2 },
    });
    expect(await check(admin, "app_origins")).toMatchObject({
      status: "pass",
      details: { origin: APP_ORIGIN, source: "variable" },
    });
    expect(await check(admin, "webhook_secret")).toMatchObject({
      status: "pass",
      details: { masked: `••••${api.fake.config.webhookSecret.slice(-4)}` },
    });
    expect(await check(admin, "billing")).toMatchObject({
      status: "pass",
      details: { mode: "self_host" },
    });
    expect(await instanceState()).toEqual(before);
  });

  it("T-087 a section not set up yet is off, with what to do", async () => {
    const { admin } = await api.sessions();
    expect(await check(admin, "model_gateway")).toMatchObject({
      status: "off",
      problem: { code: "deployment.gateway_not_set" },
    });
    expect(await check(admin, "tracking")).toMatchObject({
      status: "off",
      problem: { code: "tracking_domain.not_configured" },
    });
    const runtime = createEventRuntime(env);
    await runtime.db.forInstance().delete(vaultEntries);
    const webhook = await check(admin, "webhook_secret");
    expect(webhook).toMatchObject({
      status: "off",
      problem: { code: "deployment.webhook_secret_missing" },
    });
    expect(webhook.problem?.message).toContain("BuildBase console");
  });

  it("T-087 a failing check says why: BuildBase refusing the details or the token, an app address not allowed", async () => {
    const { admin } = await api.sessions();
    const { config } = api.fake;
    const clientId = config.clientId;
    config.clientId = "another-client";
    try {
      expect(await check(admin, "buildbase")).toMatchObject({
        status: "fail",
        problem: { code: "setup.credentials_refused", details: { fields: ["clientId"] } },
      });
    } finally {
      config.clientId = clientId;
    }
    // BuildBase no longer takes the saved org API token (revoked in its console).
    const apiToken = config.apiToken;
    config.apiToken = `${config.orgId}:revoked-in-the-console`;
    try {
      expect(await check(admin, "api_token")).toMatchObject({
        status: "fail",
        problem: { code: "buildbase.api_token_refused" },
      });
    } finally {
      config.apiToken = apiToken;
    }
    expect(await check(admin, "app_origins", "https://elsewhere.example")).toMatchObject({
      status: "fail",
      problem: {
        code: "deployment.origin_not_allowed",
        details: { origin: "https://elsewhere.example" },
      },
    });
    const noOrigin = await api.call("/v1/deployment/checks/app_origins", admin, {
      method: "POST",
    });
    const unknown: CheckJson = await noOrigin.json();
    expect(unknown.problem?.code).toBe("deployment.origin_unknown");
  });

  it("T-087 the tracking check reads the zone with the saved Cloudflare token, and says when Cloudflare refuses it", async () => {
    const { admin } = await api.sessions();
    saas.tokens.add(SAAS_TOKEN);
    saas.zones.push({ ...ZONE });
    const connected = await api.call(
      "/v1/tracking-domains/setup",
      admin,
      fromApp({
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ zoneId: ZONE.id, token: SAAS_TOKEN }),
      }),
    );
    expect(connected.status).toBe(200);
    expect(await check(admin, "tracking")).toMatchObject({
      status: "pass",
      details: { zoneName: ZONE.name, cnameTarget: ZONE.fallbackOrigin },
    });
    saas.tokens.clear();
    expect((await check(admin, "tracking")).status).toBe("fail");
  });

  it("T-087 the AI Gateway check passes once one is named", async () => {
    const { admin } = await api.sessions();
    const saved = await api.call(
      "/v1/settings/model_gateway/instance",
      admin,
      fromApp({
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          value: { accountId: "0123456789abcdef0123456789abcdef", gatewayId: "coldmailer" },
          version: 0,
        }),
      }),
    );
    expect(saved.status).toBe(200);
    expect(await check(admin, "model_gateway")).toMatchObject({
      status: "pass",
      details: { accountId: "0123456789abcdef0123456789abcdef", gatewayId: "coldmailer" },
    });
  });

  it("T-087 only an instance admin may run a check", async () => {
    const { admin, member } = await api.sessions();
    const response = await api.call("/v1/deployment/checks/vault", member, { method: "POST" });
    expect((await errorOf(response)).code).toBe("auth.forbidden");
    const unknown = await api.call("/v1/deployment/checks/nothing", admin, { method: "POST" });
    expect(unknown.status).toBe(400);
  });
});
