/**
 * A settings section (AC-F010-1): a key, a scope, a zod schema and a default.
 * Instance sections hold one value for the whole instance. Workspace sections
 * have two layers: the instance's value (the default for every workspace, and
 * the limits) and each workspace's override. A workspace section names the
 * numeric fields an override may not take past the instance's value
 * (AC-F010-3), and the fields kept out of the audit log (AC-F010-4).
 */
import { AppError } from "@ce/core/errors";
import { describeIssues } from "@ce/core/validation";
import type { z } from "zod";
import { SETTINGS_ERRORS } from "./errors.ts";

export type SettingsScope = "instance" | "workspace";
export const SETTINGS_SCOPES: readonly SettingsScope[] = Object.freeze(["instance", "workspace"]);

/** `atMost`: an override may not be above the instance's value; `atLeast`: not below it. */
export type LimitDirection = "atMost" | "atLeast";

/** A snake_case key such as `provider_apps`; it is the path segment of `/v1/settings/{section}`. */
export const SECTION_KEY_PATTERN = /^[a-z][a-z0-9_]*$/;

export type SectionValue = Record<string, unknown>;
type Field<Value> = Extract<keyof Value, string>;

export interface SettingsSectionInput<Value extends SectionValue, Input> {
  key: string;
  scope: SettingsScope;
  /** One sentence for the API docs and the settings screens. */
  description: string;
  schema: z.ZodType<Value, Input>;
  defaults: Input;
  /** Workspace sections only: numeric fields bounded by the instance's value. */
  limits?: Partial<Record<Field<Value>, LimitDirection>>;
  /** Fields the audit log leaves out. Settings never hold secrets (the vault does). */
  privateFields?: readonly Field<Value>[];
}

export interface SettingsSection<Value extends SectionValue = SectionValue> {
  readonly key: string;
  readonly scope: SettingsScope;
  readonly description: string;
  readonly schema: z.ZodType<Value>;
  readonly defaults: Readonly<Value>;
  readonly limits: Readonly<Record<string, LimitDirection>>;
  readonly privateFields: readonly string[];
}

function refuse(key: string, reason: string, issues: readonly string[] = []): never {
  throw new AppError(SETTINGS_ERRORS.invalidSection, { details: { section: key, reason, issues } });
}

/** Checks a section's definition; a bad one stops the Worker at start-up. */
export function defineSettingsSection<Value extends SectionValue, Input>(
  input: SettingsSectionInput<Value, Input>,
): SettingsSection<Value> {
  const { key, scope, schema } = input;
  if (!SECTION_KEY_PATTERN.test(key)) refuse(key, "key is not snake_case");
  if (!SETTINGS_SCOPES.includes(scope)) refuse(key, "scope is not instance or workspace");
  if (input.description.trim() === "") refuse(key, "description is empty");
  const parsed = schema.safeParse(input.defaults);
  if (!parsed.success)
    refuse(key, "defaults do not match the schema", describeIssues(parsed.error));
  const defaults = parsed.data;
  const limits: Record<string, LimitDirection> = {};
  for (const [field, direction] of Object.entries(input.limits ?? {}))
    if (direction !== undefined) limits[field] = direction;
  if (scope === "instance" && Object.keys(limits).length > 0)
    refuse(key, "only workspace sections have limits");
  for (const field of Object.keys(limits))
    if (typeof defaults[field] !== "number") refuse(key, `limit ${field} is not a number field`);
  const privateFields = [...(input.privateFields ?? [])];
  for (const field of privateFields)
    if (!(field in defaults)) refuse(key, `private field ${field} is not in the defaults`);
  return Object.freeze({
    key,
    scope,
    description: input.description,
    schema,
    defaults: Object.freeze(defaults),
    limits: Object.freeze(limits),
    privateFields: Object.freeze(privateFields),
  });
}

/** The limited fields where `value` goes past `instance` (AC-F010-3). */
export function limitBreaches(
  section: SettingsSection,
  value: SectionValue,
  instance: SectionValue,
): string[] {
  return Object.entries(section.limits)
    .filter(([field, direction]) => {
      const own = value[field];
      const bound = instance[field];
      if (typeof own !== "number" || typeof bound !== "number") return false;
      return direction === "atMost" ? own > bound : own < bound;
    })
    .map(([field]) => field);
}

/**
 * An override brought back within the instance's current limits: the
 * instance may tighten a limit after a workspace saved its override.
 */
export function withinLimits(
  section: SettingsSection,
  value: SectionValue,
  instance: SectionValue,
): SectionValue {
  const breaches = limitBreaches(section, value, instance);
  if (breaches.length === 0) return value;
  const clamped = { ...value };
  for (const field of breaches) clamped[field] = instance[field];
  const parsed = section.schema.safeParse(clamped);
  return parsed.success ? parsed.data : instance;
}
