/**
 * Picking a time zone (CR-174) from a list searched by city, country, offset
 * or the zone's own name, instead of typing `Europe/London` by heart. The
 * value is the IANA name the API takes, "" for none.
 */
import { Field } from "@ce/ui";
import { Combobox } from "@ce/ui/patterns";
import { timeZoneName, timeZoneOptions } from "../../lib/time-zones.ts";
import { tzw } from "./messages.ts";

export interface TimeZoneFieldProps {
  label: string;
  hint: string;
  value: string;
  onChange: (zone: string) => void;
  /** What leaving it out means, as the first choice; without it a zone has to stay chosen. */
  noneLabel?: string;
}

export function TimeZoneField({ label, hint, value, onChange, noneLabel }: TimeZoneFieldProps) {
  return (
    <Field label={label} hint={hint}>
      {(control) => (
        <Combobox
          {...control}
          options={() =>
            timeZoneOptions(value, new Date(), {
              common: tzw("timeZone.common"),
              all: tzw("timeZone.all"),
            })
          }
          value={value}
          valueLabel={value === "" ? "" : timeZoneName(value)}
          onValueChange={onChange}
          placeholder={noneLabel ?? tzw("timeZone.choose")}
          searchLabel={tzw("timeZone.search")}
          emptyText={tzw("timeZone.none")}
          {...(noneLabel === undefined ? {} : { clearLabel: noneLabel })}
        />
      )}
    </Field>
  );
}
