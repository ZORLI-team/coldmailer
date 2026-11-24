/**
 * Which column of the file feeds each field (AC-F036-1): the guess the API
 * made from the headers, which the person can change. Each field is a
 * Select of the file's columns (with a few of its values), or "Not
 * imported". A domain or an email column is needed.
 */
import { Field, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ce/ui";
import { cow, type CompaniesWord } from "./messages.ts";
import type { ImportField, ImportMapping, ImportPreview } from "../queries.ts";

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

/** The mapping with `field` fed by `column` (or by none); a column feeds one field at most. */
export function remap(
  mapping: ImportMapping,
  field: ImportField,
  column: number | null,
): ImportMapping {
  const next: ImportMapping = {};
  for (const [key, value] of Object.entries(mapping) as [ImportField, number][])
    if (key !== field && value !== column) next[key] = value;
  if (column !== null) next[field] = column;
  return next;
}

export function MappingFields({
  preview,
  mapping,
  disabled,
  onChange,
}: {
  preview: ImportPreview;
  mapping: ImportMapping;
  disabled: boolean;
  onChange: (mapping: ImportMapping) => void;
}) {
  const columnName = (index: number) => {
    const column = preview.columns[index];
    if (column === undefined) return "";
    const header =
      column.header === ""
        ? cow("companies.mapping.unnamed", { number: index + 1 })
        : column.header;
    return column.samples.length === 0
      ? header
      : cow("companies.mapping.column", { header, samples: column.samples.join(", ") });
  };
  return (
    <fieldset className="ce-import__step">
      <legend className="ui-heading">{cow("companies.mapping.title")}</legend>
      <p className="ui-small">{cow("companies.mapping.text")}</p>
      <div className="ce-import__mapping">
        {FIELDS.map(({ field, label }) => {
          const value = mapping[field];
          return (
            <Field key={field} label={cow(label)}>
              {(wiring) => (
                <Select
                  disabled={disabled}
                  value={value === undefined ? NONE : String(value)}
                  onValueChange={(picked) => {
                    onChange(remap(mapping, field, picked === NONE ? null : Number(picked)));
                  }}
                >
                  <SelectTrigger {...wiring} className="ce-import__select">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>{cow("companies.mapping.none")}</SelectItem>
                    {preview.columns.map((column) => (
                      <SelectItem key={column.index} value={String(column.index)}>
                        {columnName(column.index)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
          );
        })}
      </div>
    </fieldset>
  );
}
