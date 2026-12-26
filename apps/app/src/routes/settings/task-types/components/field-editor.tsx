/** One field of a task type (CR-185): what the agent fills in, and how its answer is checked. */
import {
  TASK_FIELD_CHOICES_MAX,
  TASK_LABEL_MAX_CHARACTERS,
  TASK_NOTE_MAX_CHARACTERS,
} from "@ce/core/constants";
import { Button, CheckboxField, Field, Input, WhyDisclosure } from "@ce/ui";
import { TagInput } from "@ce/ui/patterns";
import { Choose } from "../../../tasks/components/choose.tsx";
import { takesOptions, takesWords, wholeNumber, type FieldDraft, type TypeField } from "./draft.ts";
import { ttw } from "./messages.ts";

const KINDS: readonly TypeField["kind"][] = [
  "text",
  "number",
  "link",
  "choice",
  "yes_no",
  "list",
  "table",
];

export function Words({
  label,
  hint,
  error,
  values,
  most,
  onChange,
}: {
  label: string;
  hint?: string;
  error?: string | undefined;
  values: readonly string[];
  most: number;
  onChange: (values: readonly string[]) => void;
}) {
  return (
    <Field label={label} hint={hint} error={error}>
      {(wiring) => (
        <TagInput
          {...wiring}
          values={values}
          onChange={onChange}
          maxItems={most}
          maxLength={TASK_LABEL_MAX_CHARACTERS}
          removeLabel={(text) => ttw("tools.remove", { text })}
          addLabel={(text) => ttw("tools.add", { text })}
          suggestionsLabel={label}
        />
      )}
    </Field>
  );
}

function Checks({
  field,
  tried,
  onChange,
}: {
  field: FieldDraft;
  tried: boolean;
  onChange: (change: Partial<FieldDraft>) => void;
}) {
  const wrong = field.maxWords.trim() !== "" && wholeNumber(field.maxWords, Infinity) === null;
  return (
    <WhyDisclosure
      key={String(tried && wrong)}
      summary={ttw("field.checks")}
      // Opened on a save it stops, so the marked box is in sight (CR-226).
      open={tried && wrong ? true : undefined}
    >
      <div className="ce-task-type__fields">
        <Field
          label={ttw("field.maxWords")}
          hint={ttw("field.maxWordsHint")}
          error={wrong ? ttw("field.maxWordsError") : undefined}
        >
          <Input
            inputMode="numeric"
            value={field.maxWords}
            onChange={(event) => {
              onChange({ maxWords: event.target.value });
            }}
          />
        </Field>
        <Words
          label={ttw("field.mustInclude")}
          values={field.mustInclude}
          most={TASK_FIELD_CHOICES_MAX}
          onChange={(mustInclude) => {
            onChange({ mustInclude });
          }}
        />
        <Words
          label={ttw("field.mustNotInclude")}
          values={field.mustNotInclude}
          most={TASK_FIELD_CHOICES_MAX}
          onChange={(mustNotInclude) => {
            onChange({ mustNotInclude });
          }}
        />
      </div>
    </WhyDisclosure>
  );
}

export interface FieldEditorProps {
  field: FieldDraft;
  /** From 1. */
  number: number;
  /** Whether the person tried to save, so what is missing is marked. */
  tried: boolean;
  /** The product acts on its answer, so its kind, choices and need stay. */
  fixed: boolean;
  onChange: (change: Partial<FieldDraft>) => void;
  onUp: (() => void) | null;
  onRemove: (() => void) | null;
}

export function FieldEditor(props: FieldEditorProps) {
  const { field, number, tried, fixed, onChange, onUp, onRemove } = props;
  return (
    <fieldset
      className="ce-task-type__field"
      aria-label={
        field.label === ""
          ? ttw("field.heading", { number })
          : ttw("field.group", { number, label: field.label })
      }
    >
      <div className="ce-task-type__head">
        <span className="ui-label">{ttw("field.heading", { number })}</span>
        <span className="ce-task-type__moves">
          {onUp === null ? null : (
            <Button
              size="sm"
              variant="quiet"
              aria-label={ttw("field.upOne", { number })}
              onClick={onUp}
            >
              {ttw("field.up")}
            </Button>
          )}
          {onRemove === null ? null : (
            <Button
              size="sm"
              variant="quiet"
              aria-label={ttw("field.removeOne", { number })}
              onClick={onRemove}
            >
              {ttw("field.remove")}
            </Button>
          )}
        </span>
      </div>
      <div className="ce-settings__fields">
        <Field
          label={ttw("field.label")}
          error={tried && field.label.trim() === "" ? ttw("needed") : undefined}
        >
          <Input
            value={field.label}
            maxLength={TASK_LABEL_MAX_CHARACTERS}
            onChange={(event) => {
              onChange({ label: event.target.value });
            }}
          />
        </Field>
        <Field label={ttw("field.kind")}>
          {(wiring) => (
            <Choose
              wiring={wiring}
              disabled={fixed}
              value={field.kind}
              options={KINDS.map((value) => ({ value, label: ttw(`field.kind.${value}`) }))}
              onChange={(kind) => {
                onChange({ kind });
              }}
            />
          )}
        </Field>
      </div>
      {fixed ? <p className="ui-small">{ttw("field.fixed")}</p> : null}
      {takesOptions(field.kind) && !fixed ? (
        <Words
          label={ttw(field.kind === "table" ? "field.columns" : "field.choices")}
          error={tried && field.options.length === 0 ? ttw("field.optionsError") : undefined}
          values={field.options}
          most={TASK_FIELD_CHOICES_MAX}
          onChange={(options) => {
            onChange({ options });
          }}
        />
      ) : null}
      <Field label={ttw("field.help")}>
        <Input
          value={field.help}
          maxLength={TASK_NOTE_MAX_CHARACTERS}
          onChange={(event) => {
            onChange({ help: event.target.value });
          }}
        />
      </Field>
      <CheckboxField
        label={ttw("field.required")}
        checked={field.required}
        disabled={fixed}
        onCheckedChange={(checked) => {
          onChange({ required: checked === true });
        }}
      />
      <CheckboxField
        label={ttw("field.source")}
        checked={field.source}
        onCheckedChange={(checked) => {
          onChange({ source: checked === true });
        }}
      />
      {takesWords(field.kind) ? <Checks field={field} tried={tried} onChange={onChange} /> : null}
    </fieldset>
  );
}
