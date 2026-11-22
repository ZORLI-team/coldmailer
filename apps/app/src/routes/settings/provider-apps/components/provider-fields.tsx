/**
 * The fields that depend on the provider (AC-F017-2): Google's user type,
 * publishing status and optional Pub/Sub topic; Microsoft's supported
 * accounts, tenant and the day its client secret expires.
 */
import { PROVIDER_APP_SECRET_WARN_DAYS } from "@ce/core/constants";
import { Field, Input } from "@ce/ui";
import { paw } from "./messages.ts";
import { Choice } from "./choice.tsx";
import type { AppForm } from "./form-state.ts";

export interface FieldsProps {
  form: AppForm;
  change: (changes: Partial<AppForm>) => void;
}

export function TextField({
  label,
  hint,
  value,
  onChange,
  type = "text",
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
  type?: "text" | "password" | "date";
}) {
  return (
    <Field label={label} {...(hint === undefined ? {} : { hint })}>
      <Input
        type={type}
        autoComplete="off"
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
    </Field>
  );
}

function GoogleFields({ form, change }: FieldsProps) {
  return (
    <>
      <Choice
        label={paw("providerApps.form.googleAudience")}
        value={form.audience}
        options={[
          { value: "internal", label: paw("providerApps.form.googleAudience.internal") },
          { value: "external", label: paw("providerApps.form.googleAudience.external") },
        ]}
        onChange={(audience) => {
          change({ audience });
        }}
      />
      {form.audience === "external" ? (
        <Choice
          label={paw("providerApps.form.publishing")}
          value={form.publishingStatus}
          options={[
            { value: "production", label: paw("providerApps.form.publishing.production") },
            { value: "testing", label: paw("providerApps.form.publishing.testing") },
          ]}
          onChange={(publishingStatus) => {
            change({ publishingStatus });
          }}
        />
      ) : null}
      <TextField
        label={paw("providerApps.form.pubsub")}
        hint={paw("providerApps.form.pubsubHint")}
        value={form.pubsubTopic}
        onChange={(pubsubTopic) => {
          change({ pubsubTopic });
        }}
      />
    </>
  );
}

function MicrosoftFields({ form, change }: FieldsProps) {
  return (
    <>
      <Choice
        label={paw("providerApps.form.microsoftAudience")}
        value={form.audience}
        options={[
          {
            value: "multi_tenant",
            label: paw("providerApps.form.microsoftAudience.multi_tenant"),
          },
          {
            value: "single_tenant",
            label: paw("providerApps.form.microsoftAudience.single_tenant"),
          },
        ]}
        onChange={(audience) => {
          change({ audience });
        }}
      />
      {form.audience === "single_tenant" ? (
        <TextField
          label={paw("providerApps.form.tenantId")}
          hint={paw("providerApps.form.tenantIdHint")}
          value={form.tenantId}
          onChange={(tenantId) => {
            change({ tenantId });
          }}
        />
      ) : null}
      <TextField
        type="date"
        label={paw("providerApps.form.secretExpiresOn")}
        hint={paw("providerApps.form.secretExpiresOnHint", { days: PROVIDER_APP_SECRET_WARN_DAYS })}
        value={form.secretExpiresOn}
        onChange={(secretExpiresOn) => {
          change({ secretExpiresOn });
        }}
      />
    </>
  );
}

export function ProviderFields(props: FieldsProps) {
  return props.form.provider === "google" ? (
    <GoogleFields {...props} />
  ) : (
    <MicrosoftFields {...props} />
  );
}
