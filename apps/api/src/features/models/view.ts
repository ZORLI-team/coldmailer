/**
 * What Settings: models shows (F-026): the installed providers with their
 * suggested models and whether a key is saved (masked), whether AI Gateway
 * and the Workers AI binding are there, the stored profiles, the model each
 * task uses at the workspace level, and this month's calls and spend
 * against the cap.
 */
import { modelProviders, type ModelCatalogEntry, type ModelKeyNeed } from "@ce/adapters/models";
import type { Id } from "@ce/core/ids";
import {
  MODEL_TASKS,
  resolveProfile,
  spendPeriodOf,
  spendStatus,
  TASK_NEEDS,
  type ModelCapability,
  type ModelProfile,
  type ModelTask,
  type SpendStatus,
} from "@ce/core/models";
import type { ModelsContext } from "./context.ts";
import { DEFAULT_PROFILES, isDefaultProfile } from "./defaults.ts";
import { keyNameOf, savedKeys } from "./keys.ts";
import { storedProfiles } from "./profiles.ts";
import { gatewayOf, modelRulesOf } from "./rules.ts";
import { spendRowsOf, totalCostMicros } from "./usage.ts";

export interface ProviderView {
  readonly id: string;
  readonly name: string;
  readonly capabilities: ModelCapability[];
  readonly key: ModelKeyNeed;
  readonly models: (Omit<ModelCatalogEntry, "capabilities"> & {
    capabilities: ModelCapability[];
  })[];
  /** The masked keys saved for it, in the workspace and in the instance. */
  readonly keys: { readonly workspace: string | null; readonly instance: string | null };
}

export interface TaskView {
  readonly task: ModelTask;
  readonly needs: ModelCapability[];
  /** The model the workspace uses for the task, or null when none can do it. */
  readonly uses: (ModelProfile & { readonly source: "workspace" | "instance" | "default" }) | null;
  readonly calls: number;
  readonly costMicros: number;
}

export interface ModelsOverview {
  readonly providers: ProviderView[];
  readonly transport: { readonly gateway: boolean; readonly binding: boolean };
  readonly profiles: ModelProfile[];
  readonly tasks: TaskView[];
  readonly usage: SpendStatus & { readonly period: string };
}

export async function overviewOf(
  context: ModelsContext,
  workspaceId: Id<"ws">,
): Promise<ModelsOverview> {
  const now = context.runtime.now();
  const [stored, rules, gateway, workspaceKeys, instanceKeys, spend] = await Promise.all([
    storedProfiles(context, workspaceId),
    modelRulesOf(context, workspaceId),
    gatewayOf(context),
    savedKeys(context, workspaceId),
    savedKeys(context, null),
    spendRowsOf(context, workspaceId, now),
  ]);
  const candidates = [...stored.workspace, ...stored.instance, ...DEFAULT_PROFILES];
  const tasks = MODEL_TASKS.map((task): TaskView => {
    const needs = TASK_NEEDS[task];
    const { profile } = resolveProfile(candidates, { task, needs, scope: {} }, rules, (id) =>
      modelProviders.capabilitiesOf(id),
    );
    const rows = spend.filter((row) => row.task === task);
    const source = profile === null ? null : isDefaultProfile(profile) ? "default" : profile.level;
    return {
      task,
      needs: [...needs],
      uses:
        profile === null ||
        (source !== "workspace" && source !== "instance" && source !== "default")
          ? null
          : { ...profile, source },
      calls: rows.reduce((sum, row) => sum + row.calls, 0),
      costMicros: totalCostMicros(rows),
    };
  });
  return {
    providers: modelProviders.list().map((manifest) => ({
      id: manifest.id,
      name: manifest.name,
      capabilities: [...manifest.capabilities],
      key: manifest.key,
      models: manifest.models.map((model) => ({
        ...model,
        capabilities: [...model.capabilities],
      })),
      keys: {
        workspace: workspaceKeys.get(keyNameOf(manifest.id)) ?? null,
        instance: instanceKeys.get(keyNameOf(manifest.id)) ?? null,
      },
    })),
    transport: { gateway: gateway !== null, binding: context.binding !== null },
    profiles: [...stored.workspace, ...stored.instance],
    tasks,
    usage: {
      period: spendPeriodOf(now),
      ...spendStatus(totalCostMicros(spend), rules.monthlySpendCapUsd),
    },
  };
}
