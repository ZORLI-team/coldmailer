// T-032: the models API (Settings: models) in the Workers pool: the
// overview, profiles saved and removed per slot (AC-F026-1), the rules for
// members (AC-F026-4), provider keys kept in the vault (CL-SEC-02), and the
// permission each route checks. Fake keys only; no model is called.
import { WORKERS_AI_EMBEDDINGS, WORKERS_AI_SMALL } from "@ce/adapters/models";
import { describe, expect, it } from "vitest";
import { errorOf } from "../../http/fixtures/http.ts";
import { checked } from "../mailboxes/fixtures/mailboxes-api.ts";
import { mailboxAt } from "../domains/fixtures/domains-api.ts";
import {
  call,
  member,
  modelRowsOf,
  provisionedWorkspace,
  send,
  server,
  setSection,
  useModels,
  type As,
} from "./fixtures/models.ts";

useModels();

const KEY = "fake-anthropic-key-for-route-tests-41d7";

interface Overview {
  providers: {
    id: string;
    key: string;
    keys: { workspace: string | null; instance: string | null };
  }[];
  transport: { gateway: boolean; binding: boolean };
  profiles: { level: string; task: string | null; model: string }[];
  tasks: { task: string; uses: { model: string; source: string } | null; calls: number }[];
  usage: { period: string; spentMicros: number; capMicros: number | null; alert: boolean };
}

async function overview(as: As): Promise<Overview> {
  const response = await call("/v1/models", as);
  expect(response.status).toBe(200);
  return await response.json<Overview>();
}

const workersAi = {
  provider: "workers-ai",
  model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
  capabilities: ["chat", "structured"],
  keySource: "platform",
};

describe("GET /v1/models", () => {
  it("AC-F026-1 shows the installed providers and, with nothing chosen, the built-in default for each task", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const view = await overview(as);
    expect(checked.at(-1)).toBe("settings.read");
    expect(view.providers.map((provider) => [provider.id, provider.key])).toEqual([
      ["workers-ai", "optional"],
      ["openai", "required"],
      ["anthropic", "required"],
    ]);
    expect(view.transport).toEqual({ gateway: false, binding: true });
    expect(
      view.tasks.map((task) => [task.task, task.uses?.model ?? null, task.uses?.source ?? null]),
    ).toEqual([
      ["triage", WORKERS_AI_SMALL, "default"],
      ["drafting", WORKERS_AI_SMALL, "default"],
      ["research", WORKERS_AI_SMALL, "default"],
      ["chat", null, null],
      ["embedding", WORKERS_AI_EMBEDDINGS, "default"],
    ]);
    expect(view.usage).toMatchObject({ spentMicros: 0, capMicros: null, alert: false });
  });
});

describe("profiles", () => {
  it("AC-F026-1 a workspace model for a task is saved, shown, audited and removed again", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const saved = await send("PUT", "/v1/models/profiles", as, {
      level: "workspace",
      scopeId: null,
      task: "drafting",
      ...workersAi,
    });
    expect(saved.status).toBe(200);
    expect(checked.at(-1)).toBe("settings.update");
    expect((await saved.json<{ profile: object }>()).profile).toMatchObject({
      level: "workspace",
      task: "drafting",
      model: workersAi.model,
      temperature: null,
    });
    const drafting = (await overview(as)).tasks.find((task) => task.task === "drafting");
    expect(drafting?.uses).toMatchObject({ model: workersAi.model, source: "workspace" });

    const removed = await call("/v1/models/profiles?level=workspace&task=drafting", as, {
      method: "DELETE",
    });
    expect(await removed.json()).toEqual({ removed: true });
    const again = await call("/v1/models/profiles?level=workspace&task=drafting", as, {
      method: "DELETE",
    });
    expect(await again.json()).toEqual({ removed: false });
    expect((await overview(as)).profiles).toEqual([]);
    const { audit } = await modelRowsOf(workspaceId);
    expect(audit.map((entry) => [entry.action, entry.subject])).toEqual([
      ["model_profile.saved", "model_profile:workspace::drafting"],
      ["model_profile.removed", "model_profile:workspace::drafting"],
    ]);
  });

  it("AC-F026-1 a mailbox's model needs a mailbox of this workspace; a profile cannot claim what its provider lacks", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const mailboxId = await mailboxAt(
      workspaceId,
      `sam-${crypto.randomUUID().slice(0, 6)}@trybrightside.example`,
    );
    const body = { level: "mailbox", task: null, ...workersAi };
    const unknown = await send("PUT", "/v1/models/profiles", as, {
      ...body,
      scopeId: "mbx_01JD0000000000000000000001",
    });
    expect(unknown.status).toBe(404);
    expect(
      (await send("PUT", "/v1/models/profiles", as, { ...body, scopeId: mailboxId })).status,
    ).toBe(200);
    const claims = await send("PUT", "/v1/models/profiles", as, {
      ...body,
      scopeId: mailboxId,
      capabilities: ["tools"],
    });
    expect(claims.status).toBe(422);
    expect((await errorOf(claims)).code).toBe("model.invalid_profile");
    const unscoped = await send("PUT", "/v1/models/profiles", as, { ...body, scopeId: null });
    expect((await errorOf(unscoped)).code).toBe("model.invalid_profile");
    const gone = await send("PUT", "/v1/models/profiles", as, {
      ...body,
      scopeId: mailboxId,
      provider: "gone",
    });
    expect((await errorOf(gone)).code).toBe("model.unknown_provider");
  });

  it("AC-F026-4 a member's model must use a provider the workspace allows; the workspace's own may use any", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    await setSection(workspaceId, "models", {
      allowedProviders: ["workers-ai"],
      membersMayChoose: true,
      monthlySpendCapUsd: 25,
    });
    const anthropic = {
      provider: "anthropic",
      model: "claude-haiku-4-5",
      capabilities: ["chat", "structured"],
      keySource: "workspace",
    };
    const refused = await send("PUT", "/v1/models/profiles", as, {
      level: "member",
      scopeId: "usr_sam",
      task: null,
      ...anthropic,
    });
    expect(refused.status).toBe(422);
    expect((await errorOf(refused)).code).toBe("model.provider_not_allowed");
    const allowed = await send("PUT", "/v1/models/profiles", as, {
      level: "workspace",
      scopeId: null,
      task: "triage",
      ...anthropic,
    });
    expect(allowed.status).toBe(200);
    expect((await overview(as)).usage.capMicros).toBe(25_000_000);
  });

  it("the instance admin chooses the instance's model, which every workspace then uses", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const saved = await send("PUT", "/v1/models/instance/profiles", as, {
      task: "research",
      ...workersAi,
    });
    expect(saved.status).toBe(200);
    expect(checked.at(-1)).toBe("instance_settings.update");
    const other = member((await provisionedWorkspace()).workspaceId);
    const research = (await overview(other)).tasks.find((task) => task.task === "research");
    expect(research?.uses).toMatchObject({ model: workersAi.model, source: "instance" });
    const removed = await call("/v1/models/instance/profiles?task=research", as, {
      method: "DELETE",
    });
    expect(await removed.json()).toEqual({ removed: true });
  });
});

describe("provider keys", () => {
  it("CL-SEC-02 a workspace key is saved in the vault, answered only masked, and forgotten; it needs a recent sign-in", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const stale = await send(
      "PUT",
      "/v1/models/keys/anthropic",
      { ...as, stale: true },
      { key: KEY },
    );
    expect(stale.status).toBe(403);
    const saved = await send("PUT", "/v1/models/keys/anthropic", as, { key: KEY });
    expect(saved.status).toBe(200);
    const text = await saved.text();
    expect(JSON.parse(text)).toEqual({ provider: "anthropic", masked: "••••41d7" });
    expect(text).not.toContain(KEY.slice(0, 20));
    const view = await overview(as);
    expect(view.providers.find((provider) => provider.id === "anthropic")?.keys).toEqual({
      workspace: "••••41d7",
      instance: null,
    });
    expect((await modelRowsOf(workspaceId)).keys.map((entry) => entry.name)).toEqual([
      "models.key.anthropic",
    ]);
    const forgotten = await call("/v1/models/keys/anthropic", as, { method: "DELETE" });
    expect(await forgotten.json()).toEqual({ provider: "anthropic", masked: null });
    expect((await modelRowsOf(workspaceId)).keys).toEqual([]);
    const unknown = await send("PUT", "/v1/models/keys/gone", as, { key: KEY });
    expect((await errorOf(unknown)).code).toBe("model.unknown_provider");
    expect(server.calls).toEqual([]);
  });

  it("the instance's key is the instance admin's", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const saved = await send("PUT", "/v1/models/instance/keys/openai", as, {
      key: "fake-openai-key-0000",
    });
    expect(saved.status).toBe(200);
    expect(checked.at(-1)).toBe("instance_settings.update");
    const view = await overview(as);
    expect(view.providers.find((provider) => provider.id === "openai")?.keys.instance).toBe(
      "••••0000",
    );
    const denied = await send(
      "PUT",
      "/v1/models/instance/keys/openai",
      { ...as, deny: "instance_settings.update" },
      {
        key: "fake-openai-key-1111",
      },
    );
    expect(denied.status).toBe(403);
    await call("/v1/models/instance/keys/openai", as, { method: "DELETE" });
  });
});
