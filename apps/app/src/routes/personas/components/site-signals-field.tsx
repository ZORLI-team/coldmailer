/**
 * How a persona uses site signals (CR-141): for each signal of the
 * catalog, not used, required (a company whose pages were read and lacked
 * it is turned away), ruled out (one that shows it is turned away) or a
 * boost (it adds to the fit score), and the why note.
 */
import { Field, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ce/ui";
import { SIGNAL_CODES, SIGNAL_WORDS } from "../../../components/site-signals/labels.ts";
import { NO_SITE_SIGNALS, useOf, withUse, type SignalUse, type SiteSignalsDraft } from "./draft.ts";
import { pew, type PersonasWord } from "./messages.ts";
import { Part } from "./part.tsx";
import { WhyField } from "./why-field.tsx";

const USES: Readonly<Record<SignalUse, PersonasWord>> = {
  off: "personas.siteSignals.off",
  required: "personas.siteSignals.required",
  excluded: "personas.siteSignals.excluded",
  boosted: "personas.siteSignals.boosted",
};
const USE_ORDER = Object.keys(USES) as SignalUse[];

export function SiteSignalsField({
  value = NO_SITE_SIGNALS,
  onChange,
}: {
  value?: SiteSignalsDraft | undefined;
  onChange: (next: SiteSignalsDraft) => void;
}) {
  return (
    <Part legend="personas.siteSignals.legend" hint="personas.siteSignals.hint">
      <div className="ce-persona__signals">
        {SIGNAL_CODES.map((code) => (
          <Field key={code} label={SIGNAL_WORDS[code].label}>
            {(wiring) => (
              <Select
                value={useOf(value, code)}
                onValueChange={(use) => {
                  onChange(withUse(value, code, use as SignalUse));
                }}
              >
                <SelectTrigger {...wiring}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {USE_ORDER.map((use) => (
                    <SelectItem key={use} value={use}>
                      {pew(USES[use])}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Field>
        ))}
      </div>
      <WhyField
        value={value.why}
        onChange={(why) => {
          onChange({ ...value, why });
        }}
      />
    </Part>
  );
}
