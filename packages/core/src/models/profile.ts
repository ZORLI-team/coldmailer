/**
 * Model profiles (F-026): which provider and model a task uses at one level.
 * A profile is stored for a slot, the level it applies at (a campaign, a
 * mailbox, a member, the workspace or the instance), the id of that
 * campaign, mailbox or member, and the task it is for (or every task). A
 * request may also name its own profile for one call.
 */
import { z } from "zod";
import { MODEL_CAPABILITIES, type ModelCapability, type ModelPricing } from "./provider.ts";
import { MODEL_NAME_MAX_CHARACTERS } from "../constants/index.ts";

/** The resolution order, most specific first (AC-F026-1). */
export const MODEL_LEVELS = Object.freeze([
  "request",
  "campaign",
  "mailbox",
  "member",
  "workspace",
  "instance",
] as const);
export type ModelLevel = (typeof MODEL_LEVELS)[number];

/** Levels a profile is stored at; a request's profile lives only for its call. */
export const STORED_MODEL_LEVELS = Object.freeze([
  "campaign",
  "mailbox",
  "member",
  "workspace",
  "instance",
] as const satisfies readonly ModelLevel[]);
export type StoredModelLevel = (typeof STORED_MODEL_LEVELS)[number];

/** Levels that name a campaign, mailbox or member. */
export const SCOPED_MODEL_LEVELS: readonly ModelLevel[] = Object.freeze([
  "campaign",
  "mailbox",
  "member",
]);

/** Levels below the workspace: the choices the workspace's rules for members apply to (AC-F026-4). */
export const MEMBER_CHOICE_LEVELS: readonly ModelLevel[] = Object.freeze([
  "request",
  "campaign",
  "mailbox",
  "member",
]);

/** The AI tasks of the product; a profile names one, or none for every task. */
export const MODEL_TASKS = Object.freeze([
  "triage",
  "drafting",
  "research",
  "chat",
  "embedding",
] as const);
export type ModelTask = (typeof MODEL_TASKS)[number];

/** What each task asks of a model. */
export const TASK_NEEDS: Readonly<Record<ModelTask, readonly ModelCapability[]>> = Object.freeze({
  triage: ["structured"],
  drafting: ["structured"],
  research: ["structured"],
  chat: ["chat", "tools"],
  embedding: ["embed"],
});

/**
 * Whose key pays for a call: `platform` (Workers AI on this Cloudflare
 * account, no key), or the key the workspace or the instance saved for the
 * provider in its vault.
 */
export const MODEL_KEY_SOURCES = Object.freeze(["platform", "workspace", "instance"] as const);
export type ModelKeySource = (typeof MODEL_KEY_SOURCES)[number];

export const PROVIDER_ID_PATTERN = /^[a-z][a-z0-9-]*$/;

const TEMPERATURE_HIGHEST = 2;

export const modelPricingSchema = z.strictObject({
  inputUsdPerMillion: z.number().nonnegative(),
  outputUsdPerMillion: z.number().nonnegative(),
}) satisfies z.ZodType<ModelPricing>;

/** What a profile chooses: the same for a stored profile and a request's own. */
export const modelChoiceSchema = z.strictObject({
  provider: z.string().regex(PROVIDER_ID_PATTERN),
  model: z.string().trim().min(1).max(MODEL_NAME_MAX_CHARACTERS),
  capabilities: z
    .array(z.enum(MODEL_CAPABILITIES))
    .min(1)
    .transform((list) => [...new Set(list)]),
  keySource: z.enum(MODEL_KEY_SOURCES),
  temperature: z.number().min(0).max(TEMPERATURE_HIGHEST).nullable().default(null),
  maxTokens: z.number().int().positive().nullable().default(null),
  /** Estimated prices; null takes the provider's catalog price for the model, if it lists one. */
  pricing: modelPricingSchema.nullable().default(null),
});
export type ModelChoice = z.output<typeof modelChoiceSchema>;
export type ModelChoiceInput = z.input<typeof modelChoiceSchema>;

export interface ModelProfile extends ModelChoice {
  readonly level: ModelLevel;
  /** The campaign, mailbox or member it applies to; null at the workspace, the instance and a request. */
  readonly scopeId: string | null;
  /** The task it is for; null for every task. */
  readonly task: ModelTask | null;
}

/** A stored profile's key: `level:scope:task`, with `*` for every task. */
export function slotOf(profile: Pick<ModelProfile, "level" | "scopeId" | "task">): string {
  return `${profile.level}:${profile.scopeId ?? ""}:${profile.task ?? "*"}`;
}

/** Where a call runs: the ids the campaign, mailbox and member levels match. */
export interface ModelScope {
  readonly campaignId?: string | null | undefined;
  readonly mailboxId?: string | null | undefined;
  readonly memberId?: string | null | undefined;
}

/** The scope id a level matches in `scope`; null for levels that name none. */
export function scopeIdFor(level: ModelLevel, scope: ModelScope): string | null {
  if (level === "campaign") return scope.campaignId ?? null;
  if (level === "mailbox") return scope.mailboxId ?? null;
  if (level === "member") return scope.memberId ?? null;
  return null;
}
