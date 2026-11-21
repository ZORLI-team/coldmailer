/**
 * Profile resolution (AC-F026-1): a call takes the most specific profile in
 * the order request, campaign, mailbox, member, workspace, instance. Within
 * a level a profile for the call's task comes before one for every task. A
 * profile is skipped when it, or its provider, lacks a capability the call
 * needs, when its provider is not installed, or, below the workspace, when
 * the workspace's rules for members refuse it (AC-F026-4).
 */
import {
  MEMBER_CHOICE_LEVELS,
  MODEL_LEVELS,
  SCOPED_MODEL_LEVELS,
  scopeIdFor,
  slotOf,
  type ModelLevel,
  type ModelProfile,
  type ModelScope,
  type ModelTask,
} from "./profile.ts";
import type { ModelCapability } from "./provider.ts";

export interface ResolutionCall {
  readonly task: ModelTask;
  readonly needs: readonly ModelCapability[];
  readonly scope: ModelScope;
}

/** The workspace's rules for choices below the workspace level. */
export interface MemberRules {
  /** Providers members may use; null allows every installed provider. */
  readonly allowedProviders: readonly string[] | null;
  /** Whether choices below the workspace count at all. */
  readonly membersMayChoose: boolean;
}

export type SkipReason =
  | "missing_capability"
  | "provider_missing_capability"
  | "provider_not_installed"
  | "members_may_not_choose"
  | "provider_not_allowed";

export interface Skipped {
  readonly slot: string;
  readonly reason: SkipReason;
}

export interface Resolution {
  readonly profile: ModelProfile | null;
  readonly skipped: readonly Skipped[];
}

/** The capabilities of an installed provider, or null when none is installed under `id`. */
export type ProviderCapabilities = (id: string) => readonly ModelCapability[] | null;

function applies(profile: ModelProfile, level: ModelLevel, call: ResolutionCall): boolean {
  if (profile.level !== level) return false;
  if (profile.task !== null && profile.task !== call.task) return false;
  if (!SCOPED_MODEL_LEVELS.includes(level)) return true;
  const wanted = scopeIdFor(level, call.scope);
  return wanted !== null && profile.scopeId === wanted;
}

function skipReason(
  profile: ModelProfile,
  call: ResolutionCall,
  rules: MemberRules,
  installed: ProviderCapabilities,
): SkipReason | null {
  if (MEMBER_CHOICE_LEVELS.includes(profile.level)) {
    if (!rules.membersMayChoose) return "members_may_not_choose";
    if (rules.allowedProviders !== null && !rules.allowedProviders.includes(profile.provider))
      return "provider_not_allowed";
  }
  const provides = installed(profile.provider);
  if (provides === null) return "provider_not_installed";
  if (!call.needs.every((need) => profile.capabilities.includes(need))) return "missing_capability";
  if (!call.needs.every((need) => provides.includes(need))) return "provider_missing_capability";
  return null;
}

/**
 * Picks the profile for `call` from `candidates` (stored profiles of the
 * workspace and the instance, the request's own, and the instance defaults
 * last), answering what it skipped on the way.
 */
export function resolveProfile(
  candidates: readonly ModelProfile[],
  call: ResolutionCall,
  rules: MemberRules,
  installed: ProviderCapabilities,
): Resolution {
  const skipped: Skipped[] = [];
  for (const level of MODEL_LEVELS) {
    const atLevel = candidates.filter((profile) => applies(profile, level, call));
    const ordered = [
      ...atLevel.filter((profile) => profile.task !== null),
      ...atLevel.filter((profile) => profile.task === null),
    ];
    for (const profile of ordered) {
      const reason = skipReason(profile, call, rules, installed);
      if (reason === null) return { profile, skipped };
      skipped.push({ slot: slotOf(profile), reason });
    }
  }
  return { profile: null, skipped };
}
