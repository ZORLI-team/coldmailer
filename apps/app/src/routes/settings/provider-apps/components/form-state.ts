/**
 * The add and edit form's state, and the request bodies it becomes: only the
 * fields that fit the chosen provider are sent (Google: user type, publishing
 * status, Pub/Sub topic; Microsoft: supported accounts, tenant, secret expiry).
 */
import type { NewProviderApp, ProviderApp, ProviderAppChanges } from "../queries.ts";

export type Provider = ProviderApp["provider"];
export type Audience = ProviderApp["audience"];
export type Publishing = NonNullable<ProviderApp["publishingStatus"]>;
export type Level = ProviderApp["scope"];

export interface AppForm {
  provider: Provider;
  level: Level;
  name: string;
  clientId: string;
  clientSecret: string;
  audience: Audience;
  publishingStatus: Publishing;
  tenantId: string;
  pubsubTopic: string;
  secretExpiresOn: string;
}

export const DEFAULT_AUDIENCE: Record<Provider, Audience> = {
  google: "internal",
  microsoft: "multi_tenant",
};

export function emptyForm(): AppForm {
  return {
    provider: "google",
    level: "workspace",
    name: "",
    clientId: "",
    clientSecret: "",
    audience: DEFAULT_AUDIENCE.google,
    publishingStatus: "production",
    tenantId: "",
    pubsubTopic: "",
    secretExpiresOn: "",
  };
}

export function formOf(app: ProviderApp): AppForm {
  return {
    provider: app.provider,
    level: app.scope,
    name: app.name,
    clientId: app.clientId,
    clientSecret: "",
    audience: app.audience,
    publishingStatus: app.publishingStatus ?? "production",
    tenantId: app.tenantId ?? "",
    pubsubTopic: app.pubsubTopic ?? "",
    secretExpiresOn: app.secretExpiresOn ?? "",
  };
}

const orNull = (value: string): string | null => (value.trim() === "" ? null : value.trim());

/** The provider-specific fields, with the ones that do not apply cleared. */
function details(form: AppForm) {
  if (form.provider === "google")
    return {
      audience: form.audience,
      publishingStatus: form.audience === "external" ? form.publishingStatus : null,
      pubsubTopic: orNull(form.pubsubTopic),
    };
  return {
    audience: form.audience,
    tenantId: form.audience === "single_tenant" ? orNull(form.tenantId) : null,
    secretExpiresOn: orNull(form.secretExpiresOn),
  };
}

export function newAppOf(form: AppForm): NewProviderApp {
  return {
    provider: form.provider,
    name: form.name.trim(),
    clientId: form.clientId.trim(),
    clientSecret: form.clientSecret,
    ...details(form),
  };
}

export function changesOf(form: AppForm): ProviderAppChanges {
  return {
    name: form.name.trim(),
    clientId: form.clientId.trim(),
    ...(form.clientSecret === "" ? {} : { clientSecret: form.clientSecret }),
    ...details(form),
  };
}

/** Whether the form can be sent: a new app needs its secret; an edit keeps the saved one. */
export function isComplete(form: AppForm, adding: boolean): boolean {
  if (form.name.trim() === "" || form.clientId.trim() === "") return false;
  if (adding && form.clientSecret === "") return false;
  return !(form.audience === "single_tenant" && form.tenantId.trim() === "");
}
