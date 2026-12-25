// T-087: PUT /v1/deployment/buildbase end to end on local D1, with first-run
// setup done against the fake BuildBase and real sign-in and guards. An
// instance admin changes BuildBase's details after setup; a secret left out
// keeps the saved one and BuildBase tests the result first. Fake values only.
import { RECENT_SIGNIN_FOR_SENSITIVE_MINUTES } from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import { MS_PER_MINUTE, MS_PER_SECOND } from "@ce/core/time";
import { vaultEntries } from "@ce/db";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { createEventRuntime } from "../../../events/runtime.ts";
import { saveWebhookSecret } from "../../../platform/provisioning/index.ts";
import { errorOf } from "../../fixtures/http.ts";
import { instanceState, useDeploymentApi } from "./fixtures/deployment-api.ts";

const api = useDeploymentApi();
const check = (session: string, name: string) => api.check(session, name);
const saveBuildBase = (session: string, body: Record<string, string>) =>
  api.saveBuildBase(session, body);

describe("PUT /v1/deployment/buildbase", () => {
  it("AC-F009-4 T-087 an instance admin changes BuildBase's details after setup; secrets left out are kept", async () => {
    const { admin } = await api.sessions();
    const before = await instanceState();
    const { serverUrl, orgId, clientId } = api.credentials();
    const response = await saveBuildBase(admin, { serverUrl: `${serverUrl}/`, orgId, clientId });
    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text).not.toContain(api.fake.config.clientSecret);
    expect(text).not.toContain(api.fake.config.apiToken);
    const after = await instanceState();
    // The two BuildBase secrets were kept as they were; only the setup section changed.
    expect(after.secrets).toEqual(before.secrets);
    expect(JSON.parse(text)).toMatchObject({ buildbase: { serverUrl, orgId, clientId } });
    expect(await check(admin, "buildbase")).toMatchObject({ status: "pass" });
  });

  it("AC-F009-2 T-087 a replaced secret is tested with BuildBase before anything is saved", async () => {
    const { admin } = await api.sessions();
    const before = await instanceState();
    const { serverUrl, orgId, clientId } = api.credentials();
    const refused = await saveBuildBase(admin, {
      serverUrl,
      orgId,
      clientId,
      apiToken: `${orgId}:not-the-token`,
    });
    expect(refused.status).toBe(422);
    expect(await errorOf(refused)).toMatchObject({
      code: "setup.credentials_refused",
      details: { fields: ["apiToken"] },
    });
    expect(await instanceState()).toEqual(before);

    const replaced = await saveBuildBase(admin, {
      serverUrl,
      orgId,
      clientId,
      clientSecret: api.fake.config.clientSecret,
      apiToken: api.fake.config.apiToken,
    });
    expect(replaced.status).toBe(200);
    const after = await instanceState();
    const updated = after.secrets.filter(
      (row) => !before.secrets.some((old) => JSON.stringify(old) === JSON.stringify(row)),
    );
    expect(updated.map((row) => row[0]).sort()).toEqual([
      "buildbase.api_token",
      "buildbase.client_secret",
    ]);
  });

  it("T-087 a secret left out with nothing saved is refused by name", async () => {
    const { admin } = await api.sessions();
    const runtime = createEventRuntime(env);
    await runtime.db.forInstance().delete(vaultEntries);
    await saveWebhookSecret(api.workerEnv, api.fake.config.webhookSecret, {
      actor: "test",
      correlationId: newId("cor"),
    });
    const { serverUrl, orgId, clientId } = api.credentials();
    const response = await saveBuildBase(admin, { serverUrl, orgId, clientId });
    expect(await errorOf(response)).toMatchObject({
      code: "setup.secret_missing",
      details: { fields: ["clientSecret", "apiToken"] },
    });
  });

  it("CL-SEC-01 T-087 needs an instance admin with a recent sign-in", async () => {
    const { admin, member } = await api.sessions();
    const { serverUrl, orgId, clientId } = api.credentials();
    expect((await errorOf(await saveBuildBase(member, { serverUrl, orgId, clientId }))).code).toBe(
      "auth.forbidden",
    );
    api.clock.advance(RECENT_SIGNIN_FOR_SENSITIVE_MINUTES * MS_PER_MINUTE + MS_PER_SECOND);
    expect((await errorOf(await saveBuildBase(admin, { serverUrl, orgId, clientId }))).code).toBe(
      "auth.recent_sign_in_required",
    );
  });
});
