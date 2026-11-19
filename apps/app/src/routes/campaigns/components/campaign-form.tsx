/**
 * A new campaign (F-042): its name, the persona it targets (at the
 * persona's current version; it sells the persona's offer), the sequence it
 * runs (one no other campaign runs), the mailboxes it sends from and its
 * footer. It is saved as a draft; it launches from its own screen once its
 * checks pass.
 */
import {
  Button,
  CheckboxField,
  Field,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { t } from "../../../messages/index.ts";
import type { CampaignInput } from "../queries.ts";

interface Option {
  readonly id: string;
  readonly name: string;
}

export interface CampaignFormProps {
  personas: readonly Option[];
  sequences: readonly Option[];
  mailboxes: readonly Option[];
  saving: boolean;
  onSave: (input: CampaignInput) => void;
}

function Picker({
  label,
  value,
  onChange,
  options,
  empty,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly Option[];
  empty: string;
}) {
  return (
    <Field label={label} hint={options.length === 0 ? empty : undefined}>
      {(control) => (
        <Select value={value} onValueChange={onChange} disabled={options.length === 0}>
          <SelectTrigger {...control}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {options.map((option) => (
              <SelectItem key={option.id} value={option.id}>
                {option.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </Field>
  );
}

export function CampaignForm({
  personas,
  sequences,
  mailboxes,
  saving,
  onSave,
}: CampaignFormProps) {
  const [name, setName] = useState("");
  const [personaId, setPersonaId] = useState("");
  const [sequenceId, setSequenceId] = useState("");
  const [pool, setPool] = useState<string[]>([]);
  const [postalAddress, setPostalAddress] = useState("");
  const persona = personaId !== "" ? personaId : (personas[0]?.id ?? "");
  const sequence = sequenceId !== "" ? sequenceId : (sequences[0]?.id ?? "");

  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    onSave({
      name: name.trim(),
      personaId: persona,
      sequenceId: sequence,
      mailboxIds: pool,
      subjects: [],
      footer:
        postalAddress.trim() === ""
          ? null
          : { postalAddress: postalAddress.trim(), optOutLine: t("campaigns.rules.optOutDefault") },
    });
  };

  return (
    <form className="ce-sequence__rules" aria-label={t("campaigns.newTitle")} onSubmit={submit}>
      <Field label={t("campaigns.form.name")}>
        <Input
          value={name}
          required
          onChange={(event) => {
            setName(event.target.value);
          }}
        />
      </Field>
      <Picker
        label={t("campaigns.form.persona")}
        value={persona}
        onChange={setPersonaId}
        options={personas}
        empty={t("campaigns.form.noPersona")}
      />
      <Picker
        label={t("campaigns.form.sequence")}
        value={sequence}
        onChange={setSequenceId}
        options={sequences}
        empty={t("campaigns.form.noSequence")}
      />
      <fieldset className="ce-sequence__days-set">
        <legend className="ce-step__title">{t("campaigns.rules.sendFrom")}</legend>
        {mailboxes.map((mailbox) => (
          <CheckboxField
            key={mailbox.id}
            label={mailbox.name}
            checked={pool.includes(mailbox.id)}
            onCheckedChange={(checked) => {
              setPool((current) =>
                checked === true
                  ? [...current, mailbox.id]
                  : current.filter((id) => id !== mailbox.id),
              );
            }}
          />
        ))}
      </fieldset>
      <Field label={t("campaigns.rules.postalAddress")} hint={t("campaigns.rules.postalHint")}>
        <Input
          value={postalAddress}
          onChange={(event) => {
            setPostalAddress(event.target.value);
          }}
        />
      </Field>
      <div>
        <Button
          type="submit"
          variant="primary"
          disabled={saving || name.trim() === "" || persona === "" || sequence === ""}
        >
          {t("campaigns.form.create")}
        </Button>
      </div>
    </form>
  );
}
