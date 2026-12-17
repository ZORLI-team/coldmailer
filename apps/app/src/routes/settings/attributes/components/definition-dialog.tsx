/**
 * Adding or editing an attribute (CR-127): its title, its key (suggested
 * from the title until edited: lower case words joined by _), what it means
 * to the AI, what it is kept about and its type, with the choices of a
 * list. What it is kept about and its type stay as they were made.
 */
import {
  ATTRIBUTE_DESCRIPTION_MAX_CHARACTERS,
  ATTRIBUTE_KEY_MAX_CHARACTERS,
  ATTRIBUTE_TITLE_MAX_CHARACTERS,
} from "@ce/core/constants";
import {
  Button,
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  Field,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
  toast,
} from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { t } from "../../../../messages/index.ts";
import {
  TARGETS,
  VALUE_TYPES,
  type Attribute,
  type AttributeTarget,
  type DefinitionChanges,
  type ValueType,
} from "../../../../components/attributes/queries.ts";
import { aaw, type AttributesWord } from "./messages.ts";

/** Lower snake_case, as the API checks it. */
const KEY_PATTERN = /^[a-z][a-z0-9]*(_[a-z0-9]+)*$/;

/** A key suggested from the title: lower case words joined by _. */
export function keyFrom(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^[^a-z]+|_+$/g, "")
    .slice(0, ATTRIBUTE_KEY_MAX_CHARACTERS);
}

const typeWord = (type: ValueType): AttributesWord =>
  type === "choice" ? "attributes.type.option.choice" : `attributes.type.${type}`;

function Choose<T extends string>(props: {
  label: string;
  hint?: string;
  value: T;
  options: readonly T[];
  word: (value: T) => string;
  disabled: boolean;
  onChange: (value: T) => void;
}) {
  return (
    <Field label={props.label} {...(props.hint === undefined ? {} : { hint: props.hint })}>
      {(wiring) => (
        <Select
          value={props.value}
          disabled={props.disabled}
          onValueChange={(value) => {
            props.onChange(value as T);
          }}
        >
          <SelectTrigger {...wiring}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {props.options.map((each) => (
              <SelectItem key={each} value={each}>
                {props.word(each)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </Field>
  );
}

export interface DefinitionDialogProps {
  editing: Attribute | null;
  /** What a new attribute is kept about at first; a company when left out. */
  target?: AttributeTarget;
  changes: DefinitionChanges;
  onClose: () => void;
}

export function DefinitionDialog(props: DefinitionDialogProps) {
  const { editing, changes, onClose } = props;
  const [title, setTitle] = useState(editing?.title ?? "");
  const [key, setKey] = useState(editing?.key ?? "");
  const [keyEdited, setKeyEdited] = useState(editing !== null);
  const [description, setDescription] = useState(editing?.description ?? "");
  const [target, setTarget] = useState<AttributeTarget>(
    editing?.appliesTo ?? props.target ?? "company",
  );
  const [type, setType] = useState<ValueType>(editing?.valueType ?? "text");
  const [choices, setChoices] = useState((editing?.choices ?? []).join("\n"));
  const list = choices
    .split("\n")
    .map((each) => each.trim())
    .filter((each) => each !== "");
  const keyOk = KEY_PATTERN.test(key);
  const ready =
    title.trim() !== "" &&
    keyOk &&
    description.trim() !== "" &&
    (type !== "choice" || list.length > 0);
  const busy = changes.create.isPending || changes.update.isPending;
  const done = {
    onSuccess: () => {
      toast(aaw("attributes.saved", { title: title.trim() }));
      onClose();
    },
  };
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (!ready) return;
    const shared = { key, title: title.trim(), description: description.trim() };
    const picked = type === "choice" ? list : null;
    if (editing === null)
      changes.create.mutate(
        { body: { ...shared, appliesTo: target, valueType: type, choices: picked } },
        done,
      );
    else
      changes.update.mutate(
        {
          path: { attributeId: editing.id },
          body: { ...shared, ...(type === "choice" ? { choices: picked } : {}) },
        },
        done,
      );
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent>
        <form onSubmit={submit} aria-label={aaw("attributes.dialogAdd")}>
          <DialogBody>
            <DialogTitle>
              {editing === null
                ? aaw("attributes.dialogAdd")
                : aaw("attributes.dialogEdit", { title: editing.title })}
            </DialogTitle>
            <DialogDescription>{aaw("attributes.dialogText")}</DialogDescription>
            <Field label={aaw("attributes.field.title")} hint={aaw("attributes.field.titleHint")}>
              <Input
                value={title}
                maxLength={ATTRIBUTE_TITLE_MAX_CHARACTERS}
                onChange={(event) => {
                  setTitle(event.target.value);
                  if (!keyEdited) setKey(keyFrom(event.target.value));
                }}
              />
            </Field>
            <Field
              label={aaw("attributes.field.key")}
              hint={aaw("attributes.field.keyHint")}
              {...(key === "" || keyOk ? {} : { error: aaw("attributes.field.keyError") })}
            >
              <Input
                value={key}
                maxLength={ATTRIBUTE_KEY_MAX_CHARACTERS}
                spellCheck={false}
                autoCapitalize="off"
                onChange={(event) => {
                  setKeyEdited(true);
                  setKey(event.target.value);
                }}
              />
            </Field>
            <Field
              label={aaw("attributes.field.meaning")}
              hint={aaw("attributes.field.meaningHint")}
            >
              <Textarea
                value={description}
                rows={3}
                maxLength={ATTRIBUTE_DESCRIPTION_MAX_CHARACTERS}
                onChange={(event) => {
                  setDescription(event.target.value);
                }}
              />
            </Field>
            <Choose
              label={aaw("attributes.field.target")}
              {...(editing === null ? {} : { hint: aaw("attributes.field.targetFixed") })}
              value={target}
              options={TARGETS}
              word={(each) => aaw(`attributes.target.option.${each}`)}
              disabled={editing !== null}
              onChange={setTarget}
            />
            <Choose
              label={aaw("attributes.field.type")}
              value={type}
              options={VALUE_TYPES}
              word={(each) => aaw(typeWord(each), { choices: "" })}
              disabled={editing !== null}
              onChange={setType}
            />
            {type === "choice" ? (
              <Field
                label={aaw("attributes.field.choices")}
                hint={aaw("attributes.field.choicesHint")}
              >
                <Textarea
                  value={choices}
                  rows={4}
                  onChange={(event) => {
                    setChoices(event.target.value);
                  }}
                />
              </Field>
            ) : null}
            {changes.create.isError || changes.update.isError ? (
              <p role="alert">{aaw("attributes.failed")}</p>
            ) : null}
          </DialogBody>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" disabled={busy}>
                {t("app.cancel")}
              </Button>
            </DialogClose>
            <Button busy={busy} type="submit" variant="primary" disabled={busy || !ready}>
              {aaw("attributes.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
