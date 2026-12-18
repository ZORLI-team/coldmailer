// T-032: usage records and spend caps (AC-F026-3) in the Workers pool,
// through the model runner against local D1 and the fake model server
// (behind a fake Workers AI binding and a fake AI Gateway).
import { modelProviders, WORKERS_AI_SMALL, workersAiManifest } from "@ce/adapters/models";
import { describe, expect, it, onTestFinished } from "vitest";
import {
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
import {
  admin,
  callIn,
  choice,
  failure,
  messages,
  triage,
  triageSchema,
} from "./fixtures/calls.ts";
import { saveKey } from "./keys.ts";
import { saveProfile } from "./profiles.ts";
import { createModelRunner } from "./run.ts";

useModels();

describe("usage and spend caps", () => {
  it("AC-F026-3 every call records tokens, latency, profile, prompt version and estimated cost, and adds to the month", async () => {
    const { workspaceId } = await provisionedWorkspace();
    let tick = 1_000;
    const context = modelsContext(() => (tick += 250));
    server.reply({ content: { intent: "question", confidence: 0.9 }, times: 2 });
    const runner = createModelRunner(context);
    const call = callIn(workspaceId, { actor: "usr_sam" });
    await runner.structured(call, { messages, schemaName: "triage", schema: triageSchema });
    await runner.structured(call, { messages, schemaName: "triage", schema: triageSchema });
    const { usage, spend } = await modelRowsOf(workspaceId);
    expect(usage).toHaveLength(2);
    for (const row of usage) {
      expect(row).toMatchObject({
        task: "triage",
        level: "default",
        provider: "workers-ai",
        model: WORKERS_AI_SMALL,
        promptVersion: "triage@1",
        outcome: "ok",
        latencyMs: 250,
        actor: "usr_sam",
        correlationId: call.correlationId,
      });
      expect(row.inputTokens).toBeGreaterThan(0);
      expect(row.outputTokens).toBeGreaterThan(0);
      expect(row.costMicros).toBeGreaterThan(0);
    }
    expect(spend).toHaveLength(1);
    expect(spend[0]).toMatchObject({
      task: "triage",
      calls: 2,
      costMicros: (usage[0]?.costMicros ?? 0) + (usage[1]?.costMicros ?? 0),
    });
  });

  it("AC-F026-3 a failed call is recorded with its code; a rate limit is model.unavailable and retryable", async () => {
    const { workspaceId } = await provisionedWorkspace();
    setBinding(false);
    await setGateway(true);
    await saveKey(modelsContext(), workspaceId, "openai", "fake-openai-key", admin);
    await saveProfile(
      modelsContext(),
      workspaceId,
      { level: "workspace", scopeId: null, task: null },
      { ...choice, provider: "openai", model: "gpt-4.1-mini", keySource: "workspace" },
      admin,
    );
    server.reply({ content: "", status: 429 });
    const error = await failure(triage(callIn(workspaceId)));
    expect([error.code, error.kind]).toEqual(["model.unavailable", "retryable"]);
    const { usage } = await modelRowsOf(workspaceId);
    expect(usage.map((row) => [row.outcome, row.errorCode, row.inputTokens])).toEqual([
      ["failed", "model.unavailable", 0],
    ]);
  });

  it("AC-F026-3 once the month's spend reaches the cap, calls are refused before reaching a model", async () => {
    const { workspaceId } = await provisionedWorkspace();
    server.reply({ content: { intent: "question", confidence: 0.9 } });
    await triage(callIn(workspaceId));
    const spent = (await modelRowsOf(workspaceId)).spend[0]?.costMicros ?? 0;
    expect(spent).toBeGreaterThan(0);
    await setSection(workspaceId, "models", {
      allowedProviders: null,
      membersMayChoose: true,
      monthlySpendCapUsd: spent / 1_000_000,
    });
    const error = await failure(triage(callIn(workspaceId)));
    expect([error.code, error.status]).toEqual(["model.spend_cap_reached", 429]);
    expect(server.calls).toHaveLength(1);
    await setSection(workspaceId, "models", {
      allowedProviders: null,
      membersMayChoose: true,
      monthlySpendCapUsd: null,
    });
    server.reply({ content: { intent: "question", confidence: 0.9 } });
    await expect(triage(callIn(workspaceId))).resolves.toMatchObject({ provider: "workers-ai" });
  });

  it("CR-139 a model with no price costs its provider's dearest; with a cap, one no catalog prices is refused", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const context = modelsContext();
    const unpriced = { ...choice, provider: "workers-ai", keySource: "platform" as const };
    const at = { level: "workspace" as const, scopeId: null, task: null };
    await saveProfile(context, workspaceId, at, { ...unpriced, model: "@cf/unlisted" }, admin);
    server.reply({ content: { intent: "question", confidence: 0.9 } });
    await triage(callIn(workspaceId));
    const [row] = (await modelRowsOf(workspaceId)).usage;
    expect(row?.costMicros).toBeGreaterThan(0);

    const unregister = modelProviders.register(
      { ...workersAiManifest, id: "unpriced-ai", models: [] },
      (provider) => modelProviders.create("workers-ai", provider),
    );
    onTestFinished(unregister);
    await saveProfile(
      context,
      workspaceId,
      at,
      { ...unpriced, provider: "unpriced-ai", model: "custom-model" },
      admin,
    );
    await setSection(workspaceId, "models", {
      allowedProviders: null,
      membersMayChoose: true,
      monthlySpendCapUsd: 1000,
    });
    const error = await failure(triage(callIn(workspaceId)));
    expect([error.code, error.details["reason"]]).toEqual([
      "model.spend_cap_reached",
      "unpriced_model",
    ]);
    expect(server.calls).toHaveLength(1);
  });

  it("CR-139 an answer is kept when its usage cannot be written, and the failure is logged", async () => {
    const { workspaceId } = await provisionedWorkspace();
    server.reply({ content: { intent: "interested", confidence: 0.9 } });
    const base = modelsContext();
    const { db } = base.runtime;
    const failing: typeof db = {
      ...db,
      batch: ((queries: Parameters<typeof db.batch>[0]) =>
        queries.some((query) => query.toSQL().sql.includes('"model_usage"'))
          ? Promise.reject(new Error("D1 is busy"))
          : db.batch(queries)) as typeof db.batch,
    };
    const context = { ...base, runtime: { ...base.runtime, db: failing } };
    const answer = await createModelRunner(context).structured(callIn(workspaceId), {
      messages,
      schemaName: "triage",
      schema: triageSchema,
    });
    expect(answer.value).toEqual({ intent: "interested", confidence: 0.9 });
    expect(logs.join("\n")).toContain("models.usage_not_recorded");
  });
});
