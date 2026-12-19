// T-032: the model runner in the Workers pool against local D1, the vault
// and the fake model server (behind a fake Workers AI binding and a fake AI
// Gateway): resolution (AC-F026-1), providers built from their manifests
// (AC-F026-2), the workspace's rules for members (AC-F026-4) and invalid
// output retried once (CL-AI-03). Usage and spend caps: usage.test.ts.
import { WORKERS_AI_EMBEDDINGS, WORKERS_AI_SMALL } from "@ce/adapters/models";
import { newId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import {
  admin,
  ANTHROPIC_KEY,
  callIn,
  choice,
  failure,
  messages,
  triage,
} from "./fixtures/calls.ts";
import {
  gateway,
  modelRowsOf,
  modelsContext,
  provisionedWorkspace,
  server,
  setBinding,
  setGateway,
  setSection,
  logs,
  useModels,
} from "./fixtures/models.ts";
import { saveKey } from "./keys.ts";
import { saveProfile } from "./profiles.ts";
import { createModelRunner } from "./run.ts";

useModels();

describe("resolution through the runner", () => {
  it("AC-F026-1 with nothing stored, a task runs on the built-in Workers AI default through the binding", async () => {
    const { workspaceId } = await provisionedWorkspace();
    server.reply({ content: { intent: "meeting_request", confidence: 0.92 } });
    const answer = await triage(callIn(workspaceId));
    expect(answer.value).toEqual({ intent: "meeting_request", confidence: 0.92 });
    expect([answer.provider, answer.model]).toEqual(["workers-ai", WORKERS_AI_SMALL]);
    expect(server.calls[0]?.model).toBe(WORKERS_AI_SMALL);
    expect(gateway.requests).toEqual([]);
    const { usage } = await modelRowsOf(workspaceId);
    expect(usage.map((row) => [row.level, row.slot, row.keySource])).toEqual([
      ["default", null, "platform"],
    ]);
  });

  it("AC-F026-1 a mailbox's profile wins over the workspace's for that mailbox's calls only", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const context = modelsContext();
    const mailboxId = newId("mbx");
    const workspaceChoice = {
      ...choice,
      provider: "workers-ai",
      model: "@cf/workspace-model",
      keySource: "platform" as const,
    };
    await saveProfile(
      context,
      workspaceId,
      { level: "workspace", scopeId: null, task: null },
      workspaceChoice,
      admin,
    );
    await saveProfile(
      context,
      workspaceId,
      { level: "member", scopeId: "usr_sam", task: "triage" },
      { ...workspaceChoice, model: "@cf/member-model" },
      admin,
    );
    server.reply({ content: { intent: "question", confidence: 0.8 }, times: 3 });
    expect((await triage(callIn(workspaceId))).model).toBe("@cf/workspace-model");
    expect((await triage(callIn(workspaceId, { scope: { memberId: "usr_sam" } }))).model).toBe(
      "@cf/member-model",
    );
    expect(
      (await triage(callIn(workspaceId, { scope: { memberId: "usr_other", mailboxId } }))).model,
    ).toBe("@cf/workspace-model");
    const { usage } = await modelRowsOf(workspaceId);
    expect(usage.map((row) => row.slot)).toEqual([
      "workspace::*",
      "member:usr_sam:triage",
      "workspace::*",
    ]);
  });

  it("AC-F026-1 a profile without structured output is skipped for triage; embeddings take the embeddings default", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const context = modelsContext();
    await saveProfile(
      context,
      workspaceId,
      { level: "workspace", scopeId: null, task: null },
      {
        ...choice,
        capabilities: ["chat"],
        provider: "workers-ai",
        model: "@cf/chat-only",
        keySource: "platform",
      },
      admin,
    );
    server.reply({ content: { intent: "question", confidence: 0.8 } });
    expect((await triage(callIn(workspaceId))).model).toBe(WORKERS_AI_SMALL);
    const runner = createModelRunner(context);
    expect((await runner.chat(callIn(workspaceId, { task: "drafting" }), { messages })).model).toBe(
      WORKERS_AI_SMALL,
    );
    const embedded = await runner.embed(callIn(workspaceId, { task: "embedding" }), {
      texts: ["Brightside helps clinics"],
    });
    expect([embedded.model, embedded.vectors.length]).toEqual([WORKERS_AI_EMBEDDINGS, 1]);
    const tools = await failure(runner.chat(callIn(workspaceId, { task: "chat" }), { messages }));
    expect(tools.code).toBe("model.no_profile");
  });
});

describe("outside providers", () => {
  it("AC-F026-2 Anthropic runs through the instance's AI Gateway with the workspace's key from the vault", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const context = modelsContext();
    await setGateway(true);
    await saveKey(context, workspaceId, "anthropic", ANTHROPIC_KEY, admin);
    await saveProfile(
      context,
      workspaceId,
      { level: "workspace", scopeId: null, task: "triage" },
      { ...choice, provider: "anthropic", model: "claude-haiku-4-5", keySource: "workspace" },
      admin,
    );
    server.reply({ content: { intent: "interested", confidence: 0.95 } });
    const answer = await triage(callIn(workspaceId));
    expect([answer.provider, answer.model]).toEqual(["anthropic", "claude-haiku-4-5"]);
    expect(gateway.requests).toEqual([
      {
        url: "https://gateway.ai.cloudflare.com/v1/0123456789abcdef0123456789abcdef/coldmailer/compat/chat/completions",
        authorization: `Bearer ${ANTHROPIC_KEY}`,
      },
    ]);
    expect(server.calls[0]?.model).toBe("anthropic/claude-haiku-4-5");
    const { usage, keys } = await modelRowsOf(workspaceId);
    expect(usage[0]?.costMicros).toBeGreaterThan(0);
    expect(keys.map((entry) => entry.name)).toEqual(["models.key.anthropic"]);
    expect(JSON.stringify({ usage, logs })).not.toContain(ANTHROPIC_KEY);

    await setGateway(false);
    const noGateway = await failure(triage(callIn(workspaceId)));
    expect(noGateway.code).toBe("model.not_configured");
  });

  it("AC-F026-2 a profile on the instance's key fails with model.key_missing until the instance saves one", async () => {
    const { workspaceId } = await provisionedWorkspace();
    await setGateway(true);
    await saveProfile(
      modelsContext(),
      workspaceId,
      { level: "workspace", scopeId: null, task: "drafting" },
      { ...choice, provider: "openai", model: "gpt-4.1-mini", keySource: "instance" },
      admin,
    );
    const error = await failure(
      createModelRunner(modelsContext()).chat(callIn(workspaceId, { task: "drafting" }), {
        messages,
      }),
    );
    expect(error.code).toBe("model.key_missing");
    expect(server.calls).toEqual([]);
  });

  it("AC-F026-2 without a binding, Workers AI goes through the gateway with the instance's Cloudflare token", async () => {
    const { workspaceId } = await provisionedWorkspace();
    setBinding(false);
    await setGateway(false);
    expect((await failure(triage(callIn(workspaceId)))).code).toBe("model.not_configured");
    await setGateway(true);
    expect((await failure(triage(callIn(workspaceId)))).code).toBe("model.key_missing");
    await saveKey(modelsContext(), null, "workers-ai", "fake-cloudflare-token-77aa", admin);
    server.reply({ content: { intent: "question", confidence: 0.7 } });
    expect((await triage(callIn(workspaceId))).provider).toBe("workers-ai");
    expect(gateway.requests.at(-1)?.authorization).toBe("Bearer fake-cloudflare-token-77aa");
    expect(server.calls[0]?.model).toBe(`workers-ai/${WORKERS_AI_SMALL}`);
    await modelsContext().vault.forInstance().delete("models.key.workers_ai", admin);
  });
});

describe("rules and output checks", () => {
  it("AC-F026-4 a request naming a provider outside the allowed list is skipped for the workspace's model", async () => {
    const { workspaceId } = await provisionedWorkspace();
    await setSection(workspaceId, "models", {
      allowedProviders: ["workers-ai"],
      membersMayChoose: true,
      monthlySpendCapUsd: null,
    });
    server.reply({ content: { intent: "question", confidence: 0.9 } });
    const request = {
      ...choice,
      provider: "anthropic",
      model: "claude-sonnet-5-5",
      keySource: "workspace" as const,
    };
    const answer = await triage(callIn(workspaceId, { request }));
    expect(answer.provider).toBe("workers-ai");
    expect(gateway.requests).toEqual([]);
  });

  it("CL-AI-03 an answer that does not match the schema is asked again once, then fails as model.invalid_output", async () => {
    const { workspaceId } = await provisionedWorkspace();
    server.reply({ content: { intent: "question" } });
    server.reply({ content: { intent: "question", confidence: 0.6 } });
    await expect(triage(callIn(workspaceId))).resolves.toMatchObject({
      value: { intent: "question", confidence: 0.6 },
    });
    server.reply({ content: "Not JSON at all." });
    server.reply({ content: { confidence: "high" } });
    server.reply({ content: { intent: "never asked", confidence: 1 } });
    const error = await failure(triage(callIn(workspaceId)));
    expect(error.code).toBe("model.invalid_output");
    expect(server.calls).toHaveLength(4);
    const { usage } = await modelRowsOf(workspaceId);
    expect(usage.map((row) => row.outcome)).toEqual([
      "invalid_output",
      "ok",
      "invalid_output",
      "invalid_output",
    ]);
    // An invalid answer was paid for: its tokens and cost are kept (CR-139).
    for (const row of usage) {
      expect(row.inputTokens + row.outputTokens).toBeGreaterThan(0);
      expect(row.costMicros).toBeGreaterThan(0);
    }
  });
});
