/** The staff range of a fitting company: usual sizes to pick (CR-174), or the exact numbers. */
import { Field, FilterPill, FilterPillRow, Input } from "@ce/ui";
import { useId } from "react";
import { formatCount } from "../../../lib/format.ts";
import { pew } from "./messages.ts";
import { STAFF_BANDS } from "./suggestions.ts";

export interface StaffRange {
  readonly employeesMin: string;
  readonly employeesMax: string;
}

function bandName({ least, most }: (typeof STAFF_BANDS)[number]): string {
  return most === ""
    ? pew("personas.staff.from", { least: formatCount(Number(least)) })
    : pew("personas.staff.between", { least, most: formatCount(Number(most)) });
}

export function StaffField({
  value,
  problem,
  onChange,
}: {
  value: StaffRange;
  problem: string | undefined;
  onChange: (next: StaffRange) => void;
}) {
  const legendId = useId();
  return (
    <>
      <div className="ce-field">
        <span id={legendId} className="ui-label">
          {pew("personas.staff.legend")}
        </span>
        <FilterPillRow aria-labelledby={legendId}>
          {STAFF_BANDS.map((band) => {
            const pressed = value.employeesMin === band.least && value.employeesMax === band.most;
            return (
              <FilterPill
                key={band.least}
                pressed={pressed}
                onClick={() => {
                  onChange(
                    pressed
                      ? { employeesMin: "", employeesMax: "" }
                      : { employeesMin: band.least, employeesMax: band.most },
                  );
                }}
              >
                {bandName(band)}
              </FilterPill>
            );
          })}
        </FilterPillRow>
      </div>
      <div className="ce-persona__pair">
        <Field label={pew("personas.companies.employeesMin")} error={problem}>
          <Input
            inputMode="numeric"
            value={value.employeesMin}
            onChange={(event) => {
              onChange({ employeesMin: event.target.value, employeesMax: value.employeesMax });
            }}
          />
        </Field>
        <Field label={pew("personas.companies.employeesMax")}>
          <Input
            inputMode="numeric"
            value={value.employeesMax}
            onChange={(event) => {
              onChange({ employeesMin: value.employeesMin, employeesMax: event.target.value });
            }}
          />
        </Field>
      </div>
    </>
  );
}
