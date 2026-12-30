/**
 * Which column of the file feeds each field (AC-F036-1): the guess the API
 * made from the headers, which the person can change. Each field is a
 * Select of the file's columns (with a few of its values), or "Not
 * imported". A domain or an email column is needed. The workspace's own
 * attributes follow, each fed the same way (CR-261).
 */
import { Field, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ce/ui";
import { cow, type CompaniesWord } from "./messages.ts";
import { useAttributeList } from "../../../components/attributes/queries.ts";
import type { ImportAttributes, ImportField, ImportMapping, ImportPreview } from "../queries.ts";

const NONE = "none";

export const FIELDS: readonly { field: ImportField; label: CompaniesWord }[] = [
  { field: "domain", label: "companies.field.domain" },
  { field: "company_name", label: "companies.field.company_name" },
  { field: "employees", label: "companies.field.employees" },
  { field: "industry", label: "companies.field.industry" },
  { field: "location", label: "companies.field.location" },
  { field: "email", label: "companies.field.email" },
  { field: "name", label: "companies.field.name" },
  { field: "first_name", label: "companies.field.first_name" },
  { field: "last_name", label: "companies.field.last_name" },
  { field: "title", label: "companies.field.title" },
  { field: "time_zone", label: "companies.field.time_zone" },
];

/** The columns chosen: for the fields, and for the workspace's attributes by id (CR-261). */
export interface ChosenColumns {
  readonly mapping: ImportMapping;
  readonly attributes: ImportAttributes;
}

/** `columns` without `key` and without whatever `column` fed. */
const freed = <Columns extends object>(
  columns: Columns,
  key: string,
  column: number | null,
): Columns =>
  Object.fromEntries(
    Object.entries(columns).filter(([name, value]) => name !== key && value !== column),
  ) as Columns;

/** `columns` with a field or an attribute fed by `column` (or by none); a column feeds one at most. */
export function remap(
  { mapping, attributes }: ChosenColumns,
  target: { readonly field: ImportField } | { readonly attribute: string },
  column: number | null,
): ChosenColumns {
  const key = "field" in target ? target.field : target.attribute;
  const next = { mapping: freed(mapping, key, column), attributes: freed(attributes, key, column) };
  if (column === null) return next;
  return "field" in target
    ? { ...next, mapping: { ...next.mapping, [key]: column } }
    : { ...next, attributes: { ...next.attributes, [key]: column } };
}

function ColumnSelect(props: {
  label: string;
  value: number | undefined;
  columns: readonly (readonly [index: number, name: string])[];
  disabled: boolean;
  onChange: (column: number | null) => void;
}) {
  const { label, value, columns, disabled, onChange } = props;
  return (
    <Field label={label}>
      {(wiring) => (
        <Select
          disabled={disabled}
          value={value === undefined ? NONE : String(value)}
          onValueChange={(picked) => {
            onChange(picked === NONE ? null : Number(picked));
          }}
        >
          <SelectTrigger {...wiring} className="ce-import__select">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NONE}>{cow("companies.mapping.none")}</SelectItem>
            {columns.map(([index, name]) => (
              <SelectItem key={index} value={String(index)}>
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </Field>
  );
}

export function MappingFields({
  preview,
  disabled,
  onChange,
}: {
  preview: ImportPreview;
  disabled: boolean;
  onChange: (columns: ChosenColumns) => void;
}) {
  const chosen: ChosenColumns = { mapping: preview.mapping, attributes: preview.attributes };
  const saved = (useAttributeList().data?.items ?? []).filter(
    ({ appliesTo }) => appliesTo !== "member",
  );
  const columns = preview.columns.map(({ index, header, samples }) => {
    const name = header === "" ? cow("companies.mapping.unnamed", { number: index + 1 }) : header;
    return [
      index,
      samples.length === 0
        ? name
        : cow("companies.mapping.column", { header: name, samples: samples.join(", ") }),
    ] as const;
  });
  return (
    <fieldset className="ce-import__step">
      <legend className="ui-heading">{cow("companies.mapping.title")}</legend>
      <p className="ui-small">{cow("companies.mapping.text")}</p>
      <div className="ce-import__mapping">
        {FIELDS.map(({ field, label }) => (
          <ColumnSelect
            key={field}
            label={cow(label)}
            value={chosen.mapping[field]}
            columns={columns}
            disabled={disabled}
            onChange={(column) => {
              onChange(remap(chosen, { field }, column));
            }}
          />
        ))}
      </div>
      {saved.length === 0 ? null : (
        <>
          <p className="ui-small">{cow("companies.mapping.saved")}</p>
          <div className="ce-import__mapping">
            {saved.map(({ id, title, appliesTo }) => (
              <ColumnSelect
                key={id}
                label={cow(
                  appliesTo === "company"
                    ? "companies.mapping.ofCompany"
                    : "companies.mapping.ofPerson",
                  { title },
                )}
                value={chosen.attributes[id]}
                columns={columns}
                disabled={disabled}
                onChange={(column) => {
                  onChange(remap(chosen, { attribute: id }, column));
                }}
              />
            ))}
          </div>
        </>
      )}
    </fieldset>
  );
}
