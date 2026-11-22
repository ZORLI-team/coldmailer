// T-015: unsigned, forged and replayed BuildBase webhooks are refused, logged
// and change nothing (AC-F012-4, CL-SEC-03); the signing secret is saved by an
// instance admin and never answered back.
import {
  RECENT_SIGNIN_FOR_SENSITIVE_MINUTES,
  WEBHOOK_REPLAY_WINDOW_SECONDS,
} from "@ce/core/constants";
import { beforeEach, describe, expect, it } from "vitest";
import { createEventRuntime } from "../../../../events/runtime.ts";
import { BUILDBASE_WEBHOOK_SECRET } from "../../../../platform/provisioning/index.ts";
import { instanceAudit, storedText } from "../../../../platform/setup/fixtures/setup.ts";
import { createVault } from "../../../../platform/vault/index.ts";
import { errorOf } from "../../../fixtures/http.ts";
import { instanceRows, useWebhooksApi, WEBHOOK_PATH } from "./fixtures/webhooks-api.ts";

const api = useWebhooksApi();
const MS_PER_SECOND = 1000;
const MS_PER_MINUTE = 60 * MS_PER_SECOND;
const WORKSPACE = "aaaaaaaaaaaaaaaaaaaaaaaa";

let marksBefore: unknown[] = [];
beforeEach(async () => {
  marksBefore = (await instanceRows()).marks;
});

/** Nothing a refused delivery could have written: directory, delivery marks, events. */
async function nothingStored() {
  const instance = await instanceRows();
  expect(instance.directory).toEqual([]);
  expect(instance.marks).toEqual(marksBefore);
  expect(instance.events.filter((row) => row.type.startsWith("workspace."))).toEqual([]);
}

function refusals() {
  return api.logs
    .filter((log) => log.level === "warn" && log.line["msg"] === "buildbase webhook refused")
    .map((log) => log.line["code"]);
}

async function expectRefused(response: Response, code: string) {
  expect(response.status).toBe(401);
  expect((await errorOf(response)).code).toBe(code);
  await nothingStored();
  expect(refusals()).toEqual([code]);
}

describe("POST /v1/webhooks/buildbase refuses what BuildBase did not sign", () => {
  it("AC-F012-4 CL-SEC-03 rejects an unsigned delivery, logs it and changes nothing", async () => {
    const signed = await api.sign("workspace.created", { workspaceId: WORKSPACE });
    const headers = { ...signed.headers };
    delete headers["x-buildbase-signature"];
    await expectRefused(await api.deliver({ ...signed, headers }), "webhook.unsigned");
  });

  it("AC-F012-4 CL-SEC-03 rejects a forged signature, a wrong secret and a changed body", async () => {
    const signed = await api.sign("workspace.created", { workspaceId: WORKSPACE });
    const forged = await api.sign(
      "workspace.created",
      { workspaceId: WORKSPACE },
      { secret: "not-the-secret" },
    );
    const tampered = { ...signed, body: signed.body.replace(WORKSPACE, "b".repeat(24)) };
    const malformed = {
      ...signed,
      headers: { ...signed.headers, "x-buildbase-signature": "sha256=not-hex" },
    };
    for (const delivery of [forged, tampered, malformed]) {
      const response = await api.deliver(delivery);
      expect(response.status).toBe(401);
      expect((await errorOf(response)).code).toBe("webhook.signature_invalid");
    }
    await nothingStored();
    expect(refusals()).toEqual(Array(3).fill("webhook.signature_invalid"));
  });

  it("AC-F012-4 rejects a delivery signed more than WEBHOOK_REPLAY_WINDOW_SECONDS ago", async () => {
    const signed = await api.sign("workspace.created", { workspaceId: WORKSPACE });
    api.clock.advance(WEBHOOK_REPLAY_WINDOW_SECONDS * MS_PER_SECOND + MS_PER_SECOND);
    await expectRefused(await api.deliver(signed), "webhook.expired");
  });

  it("AC-F012-4 a delivery replayed within the window is acknowledged once and changes nothing more", async () => {
    const signed = await api.sign("workspace.created", { workspaceId: WORKSPACE });
    expect(await (await api.deliver(signed)).json()).toMatchObject({ outcome: "provisioned" });
    const before = await instanceRows();
    api.clock.advance(WEBHOOK_REPLAY_WINDOW_SECONDS * MS_PER_SECOND);
    const replayed = await api.deliver(signed);
    expect(replayed.status).toBe(200);
    expect(await replayed.json()).toEqual({ received: true, outcome: "duplicate" });
    expect(await instanceRows()).toEqual(before);
    expect(api.logs.some((log) => log.line["msg"] === "buildbase webhook already handled")).toBe(
      true,
    );
  });

  it("CL-SEC-02 never logs the body, the signature or the secret", async () => {
    const signed = await api.sign("workspace.created", { workspaceId: WORKSPACE });
    await api.deliver(signed);
    await api.deliver({ ...signed, body: `${signed.body} ` });
    const logged = JSON.stringify(api.logs);
    expect(logged).not.toContain(api.fake.config.webhookSecret);
    expect(logged).not.toContain(signed.headers["x-buildbase-signature"]?.slice("sha256=".length));
    expect(logged).not.toContain(WORKSPACE);
  });

  it("answers 400 for a signed delivery that does not name its workspace, and stores nothing", async () => {
    const response = await api.send("workspace.created", { workspace: { name: "No id" } });
    expect(response.status).toBe(400);
    expect(await errorOf(response)).toMatchObject({
      code: "webhook.invalid_payload",
      details: { event: "workspace.created" },
    });
    const notJson = await api.deliver({ ...(await api.sign("workspace.created", {})), body: "{" });
    expect(notJson.status).toBe(401); // the signature covers the body, so a changed body is forged
    await nothingStored();
  });

  it("acknowledges events it does not act on, and stores nothing", async () => {
    const response = await api.send("user.logged_in", { userId: WORKSPACE });
    expect(await response.json()).toEqual({ received: true, outcome: "ignored" });
    await nothingStored();
  });
});

describe("the webhook signing secret", () => {
  const save = (session: string | null, secret: unknown) =>
    api.call(`${WEBHOOK_PATH}/secret`, session, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ secret }),
    });

  async function admin() {
    const owner = api.fake.addUser({ email: `admin-${crypto.randomUUID()}@example.com` });
    const member = api.fake.addUser({ email: `member-${crypto.randomUUID()}@example.com` });
    const first = await api.signIn(owner); // the first sign-in after setup is the instance admin
    const second = await api.signIn(member);
    return { admin: first.sessionId, member: second.sessionId };
  }

  it("answers 503 until a secret is saved", async () => {
    const { admin: session } = await admin();
    const runtime = createEventRuntime(api.workerEnv);
    await createVault({ db: runtime.db, env: { MASTER_KEY: api.workerEnv.MASTER_KEY } })
      .forInstance()
      .delete(BUILDBASE_WEBHOOK_SECRET, { actor: "test", correlationId: "cor_test" });
    const response = await api.send("workspace.created", { workspaceId: WORKSPACE });
    expect(response.status).toBe(503);
    expect((await errorOf(response)).code).toBe("webhook.not_configured");
    await nothingStored();

    expect((await save(session, api.fake.config.webhookSecret)).status).toBe(200);
    expect((await api.send("workspace.created", { workspaceId: WORKSPACE })).status).toBe(200);
  });

  it("CL-SEC-01 an instance admin saves it to the vault; it is never answered or stored in clear", async () => {
    const sessions = await admin();
    const secret = `whsec-${crypto.randomUUID()}`;
    const refused = await save(sessions.member, secret);
    expect(refused.status).toBe(403);
    expect(await errorOf(refused)).toMatchObject({
      code: "auth.forbidden",
      details: { permission: "instance_settings.update" },
    });

    const response = await save(sessions.admin, secret);
    expect(response.status).toBe(200);
    const answer = await response.json<{ secret: { name: string; masked: string } }>();
    expect(answer.secret.name).toBe(BUILDBASE_WEBHOOK_SECRET);
    expect(answer.secret.masked.endsWith(secret.slice(-4))).toBe(true);
    expect(JSON.stringify(answer)).not.toContain(secret);
    expect(await storedText()).not.toContain(secret);
    expect(JSON.stringify(api.logs)).not.toContain(secret);
    expect((await instanceAudit()).map((row) => row.action)).toContain("secret.replaced");
    // Deliveries are now checked with the new secret.
    const old = await api.send("workspace.created", { workspaceId: WORKSPACE });
    expect(old.status).toBe(401);
    const fresh = await api.sign("workspace.created", { workspaceId: WORKSPACE }, { secret });
    expect((await api.deliver(fresh)).status).toBe(200);
  });

  it("CL-SEC-01 is a sensitive route: it needs a recent sign-in", async () => {
    const sessions = await admin();
    api.clock.advance(RECENT_SIGNIN_FOR_SENSITIVE_MINUTES * MS_PER_MINUTE + MS_PER_SECOND);
    const response = await save(sessions.admin, "whsec-later");
    expect(response.status).toBe(403);
    expect((await errorOf(response)).code).toBe("auth.recent_sign_in_required");
  });
});
