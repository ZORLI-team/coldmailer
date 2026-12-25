/**
 * "Edit draft": the text of each AI slot of the first email, in the Letter
 * family since the prospect reads it. Approving after a change records the
 * approval as edited (AC-F041-3).
 */
import { Field, LetterTextarea } from "@ce/ui";
import { rw } from "./messages.ts";
import { slotLabel } from "./labels.ts";

export function SlotEditor({
  names,
  values,
  unused = [],
  onChange,
}: {
  names: readonly string[];
  values: Readonly<Record<string, string>>;
  /** The parts the campaign's first email leaves out. */
  unused?: readonly string[];
  onChange: (values: Record<string, string>) => void;
}) {
  return (
    <div className="ce-review__slots" role="group" aria-label={rw("review.edit.label")}>
      <p className="ce-review__muted ui-small">{rw("review.edit.text")}</p>
      {names.map((name) => (
        <Field
          key={name}
          label={slotLabel(name)}
          hint={unused.includes(name) ? rw("review.edit.unused") : undefined}
        >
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
