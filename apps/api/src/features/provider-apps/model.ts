/**
 * What a provider app is (F-017): a Google OAuth registration, its details,
 * and the checks that keep them consistent.
 * Google apps are Internal or External (an External app is in Testing or in
 * production) and may name a Pub/Sub topic for Gmail push (D-009).
 * Apps stored for Microsoft before CR-146 are listed as unsupported.
 */
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import type { ProviderAppAudience, ProviderAppProvider, ProviderAppPublishingStatus } from "@ce/db";
import { PROVIDER_APP_ERRORS } from "./errors.ts";

export const PROVIDERS = Object.freeze(["google"] as const);
export const AUDIENCES = Object.freeze(["internal", "external"] as const);
/** What a stored app may still say: Microsoft apps were supported until CR-146. */
export const STORED_PROVIDERS = Object.freeze([...PROVIDERS, "microsoft"] as const);
export const STORED_AUDIENCES = Object.freeze([
  ...AUDIENCES,
  "single_tenant",
  "multi_tenant",
] as const);
export const PUBLISHING_STATUSES = Object.freeze(["testing", "production"] as const);

/** Google Cloud's topic name: `projects/<project id>/topics/<topic>`. */
export const PUBSUB_TOPIC_PATTERN =
  /^projects\/[a-z][a-z0-9-]+[a-z0-9]\/topics\/[A-Za-z][\w.~+%-]+$/;

/** The details of an app that are not secret; the client secret is in the vault. */
export interface ProviderAppFields {
  provider: ProviderAppProvider;
  name: string;
  clientId: string;
  audience: ProviderAppAudience;
  publishingStatus: ProviderAppPublishingStatus | null;
  pubsubTopic: string | null;
}

/** Who owns an app: a workspace, or the instance (null). */
export type Account = Id<"ws"> | null;

/** The vault entry holding an app's client secret. */
export function secretNameOf(id: Id<"app">): string {
  return `provider_app.${id.toLowerCase()}.client_secret`;
}

/** What does not fit the provider, one issue per field. */
export function fieldIssues(fields: ProviderAppFields): string[] {
  const issues: string[] = [];
  const { provider, audience } = fields;
  if (provider !== "google") return [`provider: ${provider} apps are no longer supported`];
  if (audience !== "internal" && audience !== "external")
    issues.push("audience: internal or external");
  if (fields.name.trim() === "") issues.push("name: required");
  if (fields.clientId.trim() === "") issues.push("clientId: required");
  if (audience === "external" && fields.publishingStatus === null)
    issues.push("publishingStatus: required for an External Google app");
  if (audience !== "external" && fields.publishingStatus !== null)
    issues.push("publishingStatus: only for an External Google app");
  if (fields.pubsubTopic !== null && !PUBSUB_TOPIC_PATTERN.test(fields.pubsubTopic))
    issues.push("pubsubTopic: projects/<project>/topics/<topic>");
  return issues;
}

/** Refuses details that do not fit the provider (400 `provider_app.invalid_fields`). */
export function assertFields(fields: ProviderAppFields): void {
  const issues = fieldIssues(fields);
  if (issues.length > 0)
    throw new AppError(PROVIDER_APP_ERRORS.invalidFields, { details: { issues } });
}
