/** Google's own fields (AC-F017-2): user type, publishing status and the optional Pub/Sub topic. */
import { Field, Input } from "@ce/ui";
import { paw } from "./messages.ts";
import { Choice } from "../../../../components/choice.tsx";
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
  type?: "text" | "password";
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

export function GoogleFields({ form, change }: FieldsProps) {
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
