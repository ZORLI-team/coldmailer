/**
 * The demo workspace's AI models (T-032): drafting on Workers AI's large
 * model (the other tasks keep the built-in default), the providers its
 * members may use and a monthly spend cap of $5, and this month's calls per
 * task, as the model runner records them, at 61% of the cap. No provider
 * key: keys live in the vault, which the seed cannot write. Rewritten on
 * every seed.
 */
import { eq, modelProfiles, modelSpend, settings, type ScopedQuery } from "@ce/db";
import { DEMO_ACTOR, type DemoWriteContext, type DemoWriter } from "./writers.ts";

/** The settings section the model layer reads (`apps/api/src/features/models/settings.ts`). */
const MODELS_SECTION = "models";
const DRAFTING_SLOT = "workspace::drafting";
/** The demo workspace's monthly cap, in US dollars. */
const DEMO_MONTHLY_DOLLARS = 5;

/** This month's calls and estimated cost per task, in micro-dollars (61% of the $5 cap). */
const MONTH = [
  { task: "triage", calls: 412, inputTokens: 371_000, outputTokens: 33_000, costMicros: 29_000 },
  {
    task: "drafting",
    calls: 85,
    inputTokens: 1_190_000,
    outputTokens: 170_000,
    costMicros: 1_150_000,
  },
  {
    task: "research",
    calls: 226,
    inputTokens: 5_650_000,
    outputTokens: 136_000,
    costMicros: 1_871_000,
  },
] as const;

function periodOf(time: number): string {
  return new Date(time).toISOString().slice(0, "YYYY-MM".length);
}

export const modelsWriter: DemoWriter = {
  name: "models",
  write(context: DemoWriteContext) {
    const { db, workspaceId, now } = context;
    const workspace = db.forWorkspace(workspaceId);
    const period = periodOf(now);
    const queries: ScopedQuery<unknown>[] = [
      workspace.delete(modelProfiles, eq(modelProfiles.slot, DRAFTING_SLOT)),
      workspace.delete(modelSpend, eq(modelSpend.period, period)),
      workspace.delete(settings, eq(settings.section, MODELS_SECTION)),
      workspace.insert(modelProfiles, {
        slot: DRAFTING_SLOT,
        level: "workspace",
        scopeId: null,
        task: "drafting",
        provider: "workers-ai",
        model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
        capabilities: ["chat", "structured"],
        keySource: "platform",
        temperature: null,
        maxTokens: null,
        pricing: null,
        createdBy: DEMO_ACTOR,
        updatedBy: DEMO_ACTOR,
      }),
      workspace.insert(
        modelSpend,
        MONTH.map((row) => ({ ...row, period })),
      ),
      workspace.insert(settings, {
        section: MODELS_SECTION,
        value: {
          allowedProviders: ["workers-ai", "anthropic"],
          membersMayChoose: true,
          monthlySpendCapUsd: DEMO_MONTHLY_DOLLARS,
        },
        updatedBy: DEMO_ACTOR,
      }),
    ];
    for (const query of queries) context.uow.add(query);
    // The drafting profile, a spend row per task and the models setting.
    return 1 + MONTH.length + 1;
  },
};
