/**
 * Stored model profiles (`model_profiles`): a workspace's own (at the
 * workspace, or for one of its campaigns, mailboxes or members) and the
 * instance's. A profile is saved for its slot, replacing what was there,
 * and removed by its slot; each change is audited.
 */
import { modelProviders } from "@ce/adapters/models";
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { isId, type Id } from "@ce/core/ids";
import {
  MEMBER_CHOICE_LEVELS,
  MODEL_CAPABILITIES,
  MODEL_ERRORS,
  MODEL_TASKS,
  SCOPED_MODEL_LEVELS,
  slotOf,
  type ModelCapability,
  type ModelChoice,
  type ModelProfile,
  type ModelTask,
  type StoredModelLevel,
} from "@ce/core/models";
import { auditLog, eq, mailboxes, modelProfiles, type Row, type ScopedRepository } from "@ce/db";
import type { ModelsChange, ModelsContext } from "./context.ts";
import type { KeyAccount } from "./keys.ts";
import { modelRulesOf } from "./rules.ts";

type ProfileRow = Row<typeof modelProfiles>;

export interface ProfilePlace {
  readonly level: StoredModelLevel;
  readonly scopeId: string | null;
  readonly task: ModelTask | null;
}

function isTask(value: string | null): value is ModelTask {
  return value !== null && (MODEL_TASKS as readonly string[]).includes(value);
}

function isCapability(value: string): value is ModelCapability {
  return (MODEL_CAPABILITIES as readonly string[]).includes(value);
}

export function profileOf(row: ProfileRow): ModelProfile {
  return {
    level: row.level,
    scopeId: row.scopeId ?? null,
    task: isTask(row.task) ? row.task : null,
    provider: row.provider,
    model: row.model,
    capabilities: row.capabilities.filter(isCapability),
    keySource: row.keySource,
    temperature: row.temperature ?? null,
    maxTokens: row.maxTokens ?? null,
    pricing: row.pricing ?? null,
  };
}

function repositoryOf(context: ModelsContext, account: KeyAccount): ScopedRepository {
  const { db } = context.runtime;
  return account === null ? db.forInstance() : db.forWorkspace(account);
}

/** The instance's profiles, then the workspace's (every level). */
export async function storedProfiles(
  context: ModelsContext,
  workspaceId: Id<"ws">,
): Promise<{ instance: ModelProfile[]; workspace: ModelProfile[] }> {
  const [instance, workspace] = await Promise.all([
    repositoryOf(context, null).select(modelProfiles),
    repositoryOf(context, workspaceId).select(modelProfiles),
  ]);
  return { instance: instance.map(profileOf), workspace: workspace.map(profileOf) };
}

function invalid(reason: string): AppError {
  return new AppError(MODEL_ERRORS.invalidProfile, { details: { reason } });
}

/** Checks a choice against its provider, its place and the workspace's rules for members. */
async function checkChoice(
  context: ModelsContext,
  account: KeyAccount,
  place: ProfilePlace,
  choice: ModelChoice,
): Promise<void> {
  const manifest = modelProviders.find(choice.provider);
  if (manifest === null)
    throw new AppError(MODEL_ERRORS.unknownProvider, { details: { provider: choice.provider } });
  if (!choice.capabilities.every((capability) => manifest.capabilities.includes(capability)))
    throw invalid("the provider lacks a capability the profile claims");
  if (choice.keySource === "platform" && manifest.key === "required")
    throw invalid("this provider needs a saved key");
  if (choice.keySource !== "platform" && manifest.key === "none")
    throw invalid("this provider takes no key");
  if (account === null && place.level !== "instance") throw invalid("the instance has one level");
  if (account !== null && place.level === "instance")
    throw invalid("instance profiles are the instance admin's");
  const scoped = SCOPED_MODEL_LEVELS.includes(place.level);
  if (scoped !== (place.scopeId !== null)) throw invalid("the level and the scope id do not fit");
  if (place.level === "campaign" && !isId(place.scopeId, "cmp")) throw invalid("not a campaign id");
  if (place.level === "mailbox" && account !== null) {
    if (!isId(place.scopeId, "mbx")) throw invalid("not a mailbox id");
    const found = await repositoryOf(context, account).select(mailboxes, {
      where: eq(mailboxes.id, place.scopeId),
    });
    if (found.length === 0)
      throw new AppError(CORE_ERRORS.notFound, { details: { mailbox: place.scopeId } });
  }
  if (account !== null && MEMBER_CHOICE_LEVELS.includes(place.level)) {
    const rules = await modelRulesOf(context, account);
    if (rules.allowedProviders !== null && !rules.allowedProviders.includes(choice.provider))
      throw new AppError(MODEL_ERRORS.notAllowed, { details: { provider: choice.provider } });
  }
}

function audit(
  repository: ScopedRepository,
  change: ModelsChange,
  slot: string,
  before: ProfileRow | undefined,
  after: ModelProfile | null,
) {
  return repository.insert(auditLog, {
    actor: change.actor,
    action: after === null ? "model_profile.removed" : "model_profile.saved",
    subject: `model_profile:${slot}`,
    before: before === undefined ? null : profileOf(before),
    after,
    correlationId: change.correlationId,
  });
}

/** Saves `choice` for `place`, replacing any profile in that slot. */
export async function saveProfile(
  context: ModelsContext,
  account: KeyAccount,
  place: ProfilePlace,
  choice: ModelChoice,
  change: ModelsChange,
): Promise<ModelProfile> {
  await checkChoice(context, account, place, choice);
  const profile: ModelProfile = { ...place, ...choice };
  const slot = slotOf(profile);
  const repository = repositoryOf(context, account);
  const where = eq(modelProfiles.slot, slot);
  const [before] = await repository.select(modelProfiles, { where });
  const values = {
    ...choice,
    level: place.level,
    scopeId: place.scopeId,
    task: place.task,
    capabilities: [...choice.capabilities],
    updatedBy: change.actor,
  };
  const write =
    before === undefined
      ? repository.insert(modelProfiles, { ...values, slot, createdBy: change.actor })
      : repository.update(modelProfiles, values, where);
  await context.runtime.db.batch([write, audit(repository, change, slot, before, profile)]);
  return profile;
}

/** Removes the profile in `place`'s slot; answers whether there was one. */
export async function removeProfile(
  context: ModelsContext,
  account: KeyAccount,
  place: ProfilePlace,
  change: ModelsChange,
): Promise<boolean> {
  const slot = slotOf(place);
  const repository = repositoryOf(context, account);
  const where = eq(modelProfiles.slot, slot);
  const [before] = await repository.select(modelProfiles, { where });
  if (before === undefined) return false;
  await context.runtime.db.batch([
    repository.delete(modelProfiles, where),
    audit(repository, change, slot, before, null),
  ]);
  return true;
}
