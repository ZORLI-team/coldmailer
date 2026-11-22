/**
 * Resolution for one call (AC-F026-1): the request's own profile, the
 * workspace's profiles (campaign, mailbox, member, workspace), the
 * instance's, then the built-in Workers AI default, through
 * `resolveProfile` with the workspace's rules for members (AC-F026-4) and
 * the installed providers' capabilities.
 */
import { modelProviders } from "@ce/adapters/models";
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import {
  MODEL_ERRORS,
  resolveProfile,
  slotOf,
  type ModelCapability,
  type ModelChoice,
  type ModelProfile,
  type ModelScope,
  type ModelTask,
} from "@ce/core/models";
import type { ModelsContext } from "./context.ts";
import { DEFAULT_PROFILES, isDefaultProfile } from "./defaults.ts";
import { storedProfiles } from "./profiles.ts";
import { modelRulesOf, type WorkspaceModelRules } from "./rules.ts";

export interface ResolveInput {
  readonly workspaceId: Id<"ws">;
  readonly task: ModelTask;
  readonly needs: readonly ModelCapability[];
  readonly scope?: ModelScope | undefined;
  /** A model the request itself names, for this call only. */
  readonly request?: ModelChoice | null | undefined;
}

export interface Resolved {
  readonly profile: ModelProfile;
  /** Where it came from: a level, or `default` for the built-in default. */
  readonly level: ModelProfile["level"] | "default";
  /** The stored profile's slot; null for a request's profile and the default. */
  readonly slot: string | null;
  readonly rules: WorkspaceModelRules;
}

export function requestProfileOf(choice: ModelChoice): ModelProfile {
  return { ...choice, level: "request", scopeId: null, task: null };
}

/** The profile a call uses, or 422 `model.no_profile` naming why each was skipped. */
export async function resolveCall(context: ModelsContext, input: ResolveInput): Promise<Resolved> {
  const [stored, rules] = await Promise.all([
    storedProfiles(context, input.workspaceId),
    modelRulesOf(context, input.workspaceId),
  ]);
  const candidates = [
    ...(input.request ? [requestProfileOf(input.request)] : []),
    ...stored.workspace,
    ...stored.instance,
    ...DEFAULT_PROFILES,
  ];
  const resolution = resolveProfile(
    candidates,
    { task: input.task, needs: input.needs, scope: input.scope ?? {} },
    rules,
    (id) => modelProviders.capabilitiesOf(id),
  );
  const { profile } = resolution;
  if (profile === null)
    throw new AppError(MODEL_ERRORS.noProfile, {
      details: {
        task: input.task,
        skipped: resolution.skipped.map((each) => `${each.slot} ${each.reason}`),
      },
    });
  const builtIn = isDefaultProfile(profile);
  return {
    profile,
    level: builtIn ? "default" : profile.level,
    slot: builtIn || profile.level === "request" ? null : slotOf(profile),
    rules,
  };
}
