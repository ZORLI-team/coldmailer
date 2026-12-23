/** The company's or a mailbox's own tags (CR-164): a name and a line of text each. */
import { MERGE_TAG_VALUE_MAX_CHARACTERS, MERGE_TAGS_MAX } from "@ce/core/constants";
import { Button, Field, Input } from "@ce/ui";
import "../../styles/screens/merge-tags.css";
import { mgw } from "./messages.ts";
import {
  TAG_PREFIX,
  tagName,
  tagProblem,
  tagToken,
  type CustomTag,
  type TagLevel,
} from "./tags.ts";

const EXAMPLE: Readonly<Record<TagLevel, string>> = { company: "vat_number", mailbox: "pronouns" };

export interface CustomTagsProps {
  level: TagLevel;
  tags: readonly CustomTag[];
  readOnly?: boolean;
  onChange: (tags: CustomTag[]) => void;
}

export function CustomTags({ level, tags, readOnly = false, onChange }: CustomTagsProps) {
  const prefix = TAG_PREFIX[level];
  const change = (at: number, changes: Partial<CustomTag>) => {
    onChange(tags.map((tag, index) => (index === at ? { ...tag, ...changes } : tag)));
  };
  return (
    <fieldset className="ce-merge-tags">
      <legend className="ce-merge-tags__legend">{mgw("custom.legend")}</legend>
      <p className="ui-small">
        {mgw("custom.hint", {
          example: EXAMPLE[level],
          token: tagToken(`${prefix}${EXAMPLE[level]}`),
        })}
      </p>
      {tags.map((tag, index) => {
        const number = index + 1;
        const problem = tagProblem(level, tags, index);
        return (
          <div key={index} className="ce-merge-tags__row">
            <Field
              label={mgw("custom.name", { number })}
              hint={
                tag.name === ""
                  ? undefined
                  : mgw("custom.reads", { token: tagToken(`${prefix}${tag.name}`) })
              }
              error={problem === null ? undefined : mgw(problem)}
            >
              <Input
                value={tag.name}
                readOnly={readOnly}
                spellCheck={false}
                autoCapitalize="none"
                onChange={(event) => {
                  change(index, { name: tagName(event.target.value) });
                }}
              />
            </Field>
            <Field label={mgw("custom.value", { number })}>
              <Input
                value={tag.value}
                readOnly={readOnly}
                maxLength={MERGE_TAG_VALUE_MAX_CHARACTERS}
                onChange={(event) => {
                  change(index, { value: event.target.value });
                }}
              />
            </Field>
            {readOnly ? null : (
              <Button
                variant="quiet"
                aria-label={mgw("custom.remove", { number })}
                onClick={() => {
                  onChange(tags.filter((_, at) => at !== index));
                }}
              >
                {mgw("custom.removeShort")}
              </Button>
            )}
          </div>
        );
      })}
      {readOnly || tags.length >= MERGE_TAGS_MAX ? null : (
        <div>
          <Button
            variant="quiet"
            onClick={() => {
              onChange([...tags, { name: "", value: "" }]);
            }}
          >
            {mgw("custom.add")}
          </Button>
        </div>
      )}
    </fieldset>
  );
}
