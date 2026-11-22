/**
 * What a provider app is (F-017): a Google or Microsoft OAuth registration,
 * its provider-specific details, and the checks that keep them consistent.
 * Google apps are Internal or External (an External app is in Testing or in
 * production) and may name a Pub/Sub topic for Gmail push (D-009).
 * Microsoft apps are single- or multi-tenant and may record when their
 * client secret expires, so its health can warn ahead of it.
 */
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import type { ProviderAppAudience, ProviderAppProvider, ProviderAppPublishingStatus } from "@ce/db";
import { PROVIDER_APP_ERRORS } from "./errors.ts";

export const PROVIDERS = Object.freeze(["google", "microsoft"] as const);
export const AUDIENCES = Object.freeze([
  "internal",
  "external",
  "single_tenant",
  "multi_tenant",
] as const);
export const PUBLISHING_STATUSES = Object.freeze(["testing", "production"] as const);

export const AUDIENCES_OF: Readonly<Record<ProviderAppProvider, readonly ProviderAppAudience[]>> =
  Object.freeze({
    google: ["internal", "external"],
    microsoft: ["single_tenant", "multi_tenant"],
  });

/** Google Cloud's topic name: `projects/<project id>/topics/<topic>`. */
export const PUBSUB_TOPIC_PATTERN =
  /^projects\/[a-z][a-z0-9-]+[a-z0-9]\/topics\/[A-Za-z][\w.~+%-]+$/;
/** A Microsoft directory (tenant) id: a GUID, or a verified domain such as `contoso.com`. */
export const TENANT_ID_PATTERN =
  /^([0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}|[a-z0-9-]+(\.[a-z0-9-]+)+)$/i;
/** A calendar day, `YYYY-MM-DD`, read as midnight UTC. */
export const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** The details of an app that are not secret; the client secret is in the vault. */
export interface ProviderAppFields {
  provider: ProviderAppProvider;
  name: string;
  clientId: string;
  audience: ProviderAppAudience;
  publishingStatus: ProviderAppPublishingStatus | null;
  tenantId: string | null;
  pubsubTopic: string | null;
  secretExpiresAt: number | null;
}

/** Who owns an app: a workspace, or the instance (null). */
export type Account = Id<"ws"> | null;

/** The vault entry holding an app's client secret. */
export function secretNameOf(id: Id<"app">): string {
  return `provider_app.${id.toLowerCase()}.client_secret`;
}

const DAY_LENGTH = "YYYY-MM-DD".length;

/** `YYYY-MM-DD` as epoch milliseconds (midnight UTC), or null when it is not a real day. */
export function dayToTime(day: string): number | null {
  if (!DAY_PATTERN.test(day)) return null;
  const time = Date.parse(`${day}T00:00:00Z`);
  return Number.isNaN(time) || new Date(time).toISOString().slice(0, DAY_LENGTH) !== day
    ? null
    : time;
}

export function timeToDay(time: number): string {
  return new Date(time).toISOString().slice(0, DAY_LENGTH);
}

/** What does not fit the provider, one issue per field. */
export function fieldIssues(fields: ProviderAppFields): string[] {
  const issues: string[] = [];
  const { provider, audience } = fields;
  if (!AUDIENCES_OF[provider].includes(audience))
    issues.push(`audience: ${provider} apps are ${AUDIENCES_OF[provider].join(" or ")}`);
  if (fields.name.trim() === "") issues.push("name: required");
  if (fields.clientId.trim() === "") issues.push("clientId: required");
  if (provider === "google") {
    if (audience === "external" && fields.publishingStatus === null)
      issues.push("publishingStatus: required for an External Google app");
    if (audience !== "external" && fields.publishingStatus !== null)
      issues.push("publishingStatus: only for an External Google app");
    if (fields.tenantId !== null) issues.push("tenantId: only for Microsoft apps");
    if (fields.secretExpiresAt !== null) issues.push("secretExpiresOn: only for Microsoft apps");
    if (fields.pubsubTopic !== null && !PUBSUB_TOPIC_PATTERN.test(fields.pubsubTopic))
      issues.push("pubsubTopic: projects/<project>/topics/<topic>");
  } else {
    if (audience === "single_tenant" && fields.tenantId === null)
      issues.push("tenantId: required for a single-tenant Microsoft app");
    if (audience !== "single_tenant" && fields.tenantId !== null)
      issues.push("tenantId: only for a single-tenant Microsoft app");
    if (fields.tenantId !== null && !TENANT_ID_PATTERN.test(fields.tenantId))
      issues.push("tenantId: a directory id or a domain");
    if (fields.publishingStatus !== null) issues.push("publishingStatus: only for Google apps");
    if (fields.pubsubTopic !== null) issues.push("pubsubTopic: only for Google apps");
  }
  return issues;
}

/** Refuses details that do not fit the provider (400 `provider_app.invalid_fields`). */
export function assertFields(fields: ProviderAppFields): void {
  const issues = fieldIssues(fields);
  if (issues.length > 0)
    throw new AppError(PROVIDER_APP_ERRORS.invalidFields, { details: { issues } });
}
