/**
 * The models a task may be given at the workspace level: each provider's
 * suggested models that can do what the task needs, on a key the workspace
 * can use (Workers AI needs none; others need the workspace's or the
 * instance's key). A choice is written as `provider|model|keySource`.
 */
import { mow } from "./messages.ts";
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

/**
 * The choices for a task. At the workspace level a keyed provider may use the
 * workspace's or the instance's key; at the instance level only the
 * instance's (CR-145).
 */
export function optionsFor(
  overview: ModelsOverview,
  task: TaskUse,
  level: "workspace" | "instance" = "workspace",
): ModelOption[] {
  return overview.providers.flatMap((provider) => {
    const sources: ModelProfile["keySource"][] =
      provider.key === "required"
        ? [
            ...(level === "instance" || provider.keys.workspace === null
              ? []
              : ["workspace" as const]),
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
              : mow(`models.keySource.${keySource}`, { model: model.label }),
          provider: provider.id,
          model: model.id,
          keySource,
          capabilities: model.capabilities,
        })),
      );
  });
}

/** The workspace's (or the instance's) own profile for exactly this task, if it has one. */
export function workspaceProfileOf(
  overview: ModelsOverview,
  task: TaskUse["task"],
  level: "workspace" | "instance" = "workspace",
): ModelProfile | null {
  return (
    overview.profiles.find((profile) => profile.level === level && profile.task === task) ?? null
  );
}

/** The options for a task, with the saved profile added when the catalog no longer lists it. */
export function listedOptions(
  overview: ModelsOverview,
  task: TaskUse,
  own: ModelProfile | null,
  level: "workspace" | "instance" = "workspace",
): readonly ModelOption[] {
  const options = optionsFor(overview, task, level);
  if (own === null || options.some((option) => option.value === choiceOf(own))) return options;
  return [
    ...options,
    {
      value: choiceOf(own),
      label: modelLabel(overview, own.provider, own.model),
      provider: own.provider,
      model: own.model,
      keySource: own.keySource,
      capabilities: own.capabilities,
    },
  ];
}
