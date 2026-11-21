/**
 * `defineEvent(type, version, schema)` and the catalog lookups (F-005). Each
 * (type, version) is registered once, with a zod object schema for its
 * payload and the topic queue it is dispatched to. A changed payload is a new
 * version; versions start at 1 and stay registered, so old events are still read.
 */
import { z } from "zod";
import { AppError } from "../errors/app-error.ts";
import { EVENT_TOPICS, EVENT_TYPE_PATTERN, type EventTopic } from "./envelope.ts";
import { EVENT_ERRORS } from "./errors.ts";

/** A payload schema: a zod object, so its field names can be checked. */
export type PayloadSchema = z.ZodObject<z.ZodRawShape, z.core.$ZodObjectConfig>;

/**
 * Field names that would carry message content. Payloads carry ids, never
 * bodies (F-005 limits, CL-EVENT-02); content stays in R2 and D1 rows.
 */
export const CONTENT_FIELD_NAMES = Object.freeze([
  "body",
  "bodyHtml",
  "bodyText",
  "html",
  "text",
  "content",
  "raw",
  "snippet",
  "attachments",
]);

export interface EventOptions {
  /** The topic queue the dispatcher sends it to. Default `system`. */
  topic?: EventTopic;
}

export interface EventDefinition<
  Type extends string = string,
  Version extends number = number,
  Schema extends PayloadSchema = PayloadSchema,
> {
  readonly type: Type;
  readonly version: Version;
  readonly schema: Schema;
  readonly topic: EventTopic;
}

const registry = new Map<string, EventDefinition>();
const keyOf = (type: string, version: number) => `${type}@${String(version)}`;

function refuse(type: string, version: number, reason: string): never {
  throw new AppError(EVENT_ERRORS.invalidDefinition, {
    details: { type, version, reason },
  });
}

export function defineEvent<
  const Type extends string,
  const Version extends number,
  Schema extends PayloadSchema,
>(
  type: Type,
  version: Version,
  schema: Schema,
  options: EventOptions = {},
): EventDefinition<Type, Version, Schema> {
  const topic = options.topic ?? "system";
  if (!EVENT_TYPE_PATTERN.test(type)) refuse(type, version, "type is not noun.past_tense_verb");
  if (!Number.isInteger(version) || version < 1)
    refuse(type, version, "version is not a positive integer");
  if (registry.has(keyOf(type, version))) refuse(type, version, "already registered");
  if (version > 1 && !registry.has(keyOf(type, version - 1)))
    refuse(type, version, "the previous version is not registered");
  if (!(schema instanceof z.ZodObject)) refuse(type, version, "payload schema is not an object");
  const content = Object.keys(schema.shape).filter((field) => CONTENT_FIELD_NAMES.includes(field));
  if (content.length > 0) refuse(type, version, `payload carries content: ${content.join(", ")}`);
  if (!(EVENT_TOPICS as readonly string[]).includes(topic)) refuse(type, version, "unknown topic");

  const definition = Object.freeze({ type, version, schema, topic });
  registry.set(keyOf(type, version), definition);
  return definition;
}

/** The newest registered version of `type`, or undefined. */
export function latestEventVersion(type: string): number | undefined {
  let latest: number | undefined;
  for (let version = 1; registry.has(keyOf(type, version)); version += 1) latest = version;
  return latest;
}

/** The definition for `type` at `version` (the newest when omitted), if registered. */
export function findEvent(type: string, version?: number): EventDefinition | undefined {
  const wanted = version ?? latestEventVersion(type);
  return wanted === undefined ? undefined : registry.get(keyOf(type, wanted));
}

/** Like `findEvent`, but throws `event.unregistered_type`. */
export function getEvent(type: string, version?: number): EventDefinition {
  const definition = findEvent(type, version);
  if (definition === undefined)
    throw new AppError(EVENT_ERRORS.unregisteredType, {
      details: { type, version: version ?? null },
    });
  return definition;
}

/** Every registered definition, by type then version: for docs and the event explorer. */
export function listEvents(): readonly EventDefinition[] {
  return [...registry.values()].sort(
    (left, right) => left.type.localeCompare(right.type) || left.version - right.version,
  );
}

/** True when `definition` is the registered entry for its type and version. */
export function isRegistered(definition: EventDefinition): boolean {
  return registry.get(keyOf(definition.type, definition.version)) === definition;
}
