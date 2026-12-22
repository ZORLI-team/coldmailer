/**
 * The add and edit form's state, and the request bodies it becomes: the
 * publishing status is sent only for an External app.
 */
import type { NewProviderApp, ProviderApp, ProviderAppChanges } from "../queries.ts";

export type Audience = NewProviderApp["audience"];
export type Publishing = NonNullable<ProviderApp["publishingStatus"]>;
export type Level = ProviderApp["scope"];

export interface AppForm {
  level: Level;
  name: string;
  clientId: string;
  clientSecret: string;
  audience: Audience;
  publishingStatus: Publishing;
  pubsubTopic: string;
}

export function emptyForm(): AppForm {
  return {
    level: "workspace",
    name: "",
    clientId: "",
    clientSecret: "",
    audience: "internal",
    publishingStatus: "production",
    pubsubTopic: "",
  };
}

export function formOf(app: ProviderApp): AppForm {
  return {
    level: app.scope,
    name: app.name,
    clientId: app.clientId,
    clientSecret: "",
    audience: app.audience === "external" ? "external" : "internal",
    publishingStatus: app.publishingStatus ?? "production",
    pubsubTopic: app.pubsubTopic ?? "",
  };
}

const orNull = (value: string): string | null => (value.trim() === "" ? null : value.trim());

/** Google's own fields, with the ones that do not apply cleared. */
function details(form: AppForm) {
  return {
    audience: form.audience,
    publishingStatus: form.audience === "external" ? form.publishingStatus : null,
    pubsubTopic: orNull(form.pubsubTopic),
  };
}

export function newAppOf(form: AppForm): NewProviderApp {
  return {
    provider: "google",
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
  return !adding || form.clientSecret !== "";
}
