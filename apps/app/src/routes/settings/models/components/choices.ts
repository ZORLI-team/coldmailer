/**
 * The models a task may be given at the workspace level: each provider's
 * suggested models that can do what the task needs, on a key the workspace
 * can use (Workers AI needs none; others need the workspace's or the
 * instance's key). A choice is written as `provider|model|keySource`.
 */
import { t } from "../../../../messages/index.ts";
import type { ModelProfile, ModelsOverview, TaskUse } from "../queries.ts";

export const DEFAULT_CHOICE = "default";

export interface ModelOption {
  readonly value: string;
  readonly label: string;
  readonly provider: string;
  readonly model: string;
  readonly keySource: ModelProfile["keySource"];
  readonly capabilities: ModelProfile["capabilities"];
}

export function choiceOf(profile: Pick<ModelProfile, "provider" | "model" | "keySource">): string {
  return `${profile.provider}|${profile.model}|${profile.keySource}`;
}

/** A model's short name from its provider's catalog, else its id. */
export function modelLabel(overview: ModelsOverview, provider: string, model: string): string {
  const found = overview.providers.find((each) => each.id === provider);
  return (
    found?.models.find((each) => each.id === model)?.label ?? `${found?.name ?? provider}, ${model}`
  );
}

export function optionsFor(overview: ModelsOverview, task: TaskUse): ModelOption[] {
  return overview.providers.flatMap((provider) => {
    const sources: ModelProfile["keySource"][] =
      provider.key === "required"
        ? [
            ...(provider.keys.workspace === null ? [] : ["workspace" as const]),
            ...(provider.keys.instance === null ? [] : ["instance" as const]),
          ]
        : ["platform"];
    return provider.models
      .filter((model) => task.needs.every((need) => model.capabilities.includes(need)))
      .flatMap((model) =>
        sources.map((keySource) => ({
          value: choiceOf({ provider: provider.id, model: model.id, keySource }),
          label:
            keySource === "platform"
              ? model.label
              : t(`models.keySource.${keySource}`, { model: model.label }),
          provider: provider.id,
          model: model.id,
          keySource,
          capabilities: model.capabilities,
        })),
      );
  });
}

/** The workspace's own profile for exactly this task, if it has one. */
export function workspaceProfileOf(
  overview: ModelsOverview,
  task: TaskUse["task"],
): ModelProfile | null {
  return (
    overview.profiles.find((profile) => profile.level === "workspace" && profile.task === task) ??
    null
  );
}
