/**
 * The kinds of resource in the ownership table (`resource_scopes`, F-013) and
 * the scopes each may take. A personal mailbox is private: its content is the
 * owner's alone (AC-F013-4), so it is marked `privateContent`. A feature
 * whose resources are owned adds its kind here.
 */
import { AppError } from "@ce/core/errors";
import type { ResourceScope, ResourceState } from "@ce/db";
import { z } from "zod";
import { OWNERSHIP_ERRORS } from "./errors.ts";

export const RESOURCE_SCOPES = Object.freeze([
  "personal",
  "shared",
  "instance",
] as const satisfies readonly ResourceScope[]);
export const RESOURCE_STATES = Object.freeze([
  "active",
  "awaiting_transfer",
  "awaiting_reconnection",
] as const satisfies readonly ResourceState[]);

export interface ResourceType {
  readonly key: string;
  /** The scopes a resource of this kind may take. */
  readonly scopes: readonly ResourceScope[];
  /** A personal one is private: admins see that it exists, never its content. */
  readonly privateContent: boolean;
  /** Owners take their personal items back by reconnecting (mailboxes). */
  readonly reconnects: boolean;
}

function resourceType(
  key: string,
  scopes: readonly ResourceScope[],
  options: { privateContent?: boolean; reconnects?: boolean } = {},
): ResourceType {
  return Object.freeze({
    key,
    scopes: Object.freeze([...scopes]),
    privateContent: options.privateContent === true,
    reconnects: options.reconnects === true,
  });
}

export const RESOURCE_TYPES = Object.freeze({
  mailbox: resourceType("mailbox", ["personal", "shared"], {
    privateContent: true,
    reconnects: true,
  }),
  persona: resourceType("persona", ["personal", "shared"]),
  offer: resourceType("offer", ["personal", "shared"]),
  provider_app: resourceType("provider_app", ["shared", "instance"]),
});

export type ResourceTypeKey = keyof typeof RESOURCE_TYPES;
export const RESOURCE_TYPE_KEYS = Object.freeze(Object.keys(RESOURCE_TYPES) as ResourceTypeKey[]);

export const resourceTypeSchema = z.enum(RESOURCE_TYPE_KEYS);

/** The kind named `key`; 400 `ownership.unknown_resource_type` for any other. */
export function resourceTypeOf(key: string): ResourceType {
  const parsed = resourceTypeSchema.safeParse(key);
  if (!parsed.success) throw new AppError(OWNERSHIP_ERRORS.unknownType, { details: { type: key } });
  return RESOURCE_TYPES[parsed.data];
}

/** Refuses a scope the kind cannot take (422 `ownership.scope_not_allowed`). */
export function assertScopeAllowed(type: ResourceType, scope: ResourceScope): void {
  if (!type.scopes.includes(scope))
    throw new AppError(OWNERSHIP_ERRORS.scopeNotAllowed, {
      details: { type: type.key, scope, allowed: [...type.scopes] },
    });
}
