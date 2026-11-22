/**
 * "Edit draft": the text of each AI slot of the first email, in the Letter
 * family since the prospect reads it. Approving after a change records the
 * approval as edited (AC-F041-3).
 */
import { Field, LetterTextarea } from "@ce/ui";
import { t } from "../../../messages/index.ts";
import { slotLabel } from "./labels.ts";

export function SlotEditor({
  names,
  values,
  onChange,
}: {
  names: readonly string[];
  values: Readonly<Record<string, string>>;
  onChange: (values: Record<string, string>) => void;
}) {
  return (
    <div className="ce-review__slots" role="group" aria-label={t("review.edit.label")}>
      <p className="ce-review__muted ui-small">{t("review.edit.text")}</p>
      {names.map((name) => (
        <Field key={name} label={slotLabel(name)}>
          <LetterTextarea
            rows={name === "subject" ? 1 : 3}
            value={values[name] ?? ""}
            onChange={(event) => {
              onChange({ ...values, [name]: event.target.value });
            }}
          />
        </Field>
      ))}
    </div>
  );
}
