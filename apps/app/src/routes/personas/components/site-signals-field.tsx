/**
 * How a persona uses site signals (CR-141): for each signal of the catalog,
 * and each the workspace defined for its own product (CR-180), not used,
 * required (a company whose pages were read and lacked it is turned away),
 * ruled out (one that shows it is turned away) or a boost (it adds to the
 * fit score), and the why note. Own signals are added and edited here, and
 * every persona of the workspace may use them.
 */
import { OWN_SIGNALS_MAX } from "@ce/core/constants";
import {
  Button,
  Field,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@ce/ui";
import { useState } from "react";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { SIGNAL_CODES, SIGNAL_WORDS } from "../../../components/site-signals/labels.ts";
import { useOwnSignals, type OwnSignal } from "../../../components/site-signals/own-queries.ts";
import { NO_SITE_SIGNALS, useOf, withUse, type SignalUse, type SiteSignalsDraft } from "./draft.ts";
import { pew, type PersonasWord } from "./messages.ts";
import { SignalDialog } from "./own-signals/signal-dialog.tsx";
import { Part } from "./part.tsx";
import { WhyField } from "./why-field.tsx";

const USES: Readonly<Record<SignalUse, PersonasWord>> = {
  off: "personas.siteSignals.off",
  required: "personas.siteSignals.required",
  excluded: "personas.siteSignals.excluded",
  boosted: "personas.siteSignals.boosted",
};
const USE_ORDER = Object.keys(USES) as SignalUse[];

interface PartProps {
  value: SiteSignalsDraft;
  onChange: (next: SiteSignalsDraft) => void;
}

function UseField({ code, label, value, onChange }: PartProps & { code: string; label: string }) {
  return (
    <Field label={label}>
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
  );
}

function OwnSignals({ value, onChange }: PartProps) {
  const signals = useOwnSignals();
  const [open, setOpen] = useState<OwnSignal | "new" | null>(null);
  const items = signals.data?.items ?? [];
  const known = new Set([...SIGNAL_CODES, ...items.map((each) => each.id)]);
  // A rule on a signal since removed (an old version copied) must be seen to be taken out.
  const removed = signals.isSuccess
    ? [...value.required, ...value.excluded, ...value.boosted].filter((code) => !known.has(code))
    : [];
  return (
    <>
      <h3 className="ui-label">{pew("personas.ownSignals.title")}</h3>
      <p className="ui-small ce-persona__muted">{pew("personas.ownSignals.about")}</p>
      {signals.isError ? <ApiProblem area="siteSignals" error={signals.error} /> : null}
      <div className="ce-persona__signals">
        {items.map((signal) => (
          <div key={signal.id} className="ce-persona__own-signal">
            <UseField code={signal.id} label={signal.name} value={value} onChange={onChange} />
            <Button
              variant="quiet"
              aria-label={pew("personas.ownSignals.edit", { name: signal.name })}
              onClick={() => {
                setOpen(signal);
              }}
            >
              {pew("personas.ownSignals.editShort")}
            </Button>
          </div>
        ))}
        {removed.map((code) => (
          <UseField
            key={code}
            code={code}
            label={pew("personas.ownSignals.gone")}
            value={value}
            onChange={onChange}
          />
        ))}
      </div>
      {signals.isSuccess && items.length < OWN_SIGNALS_MAX ? (
        <div>
          <Button
            variant="add"
            onClick={() => {
              setOpen("new");
            }}
          >
            {pew("personas.ownSignals.add")}
          </Button>
        </div>
      ) : null}
      {open === null ? null : (
        <SignalDialog
          editing={open === "new" ? null : open}
          onClose={() => {
            setOpen(null);
          }}
        />
      )}
    </>
  );
}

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
          <UseField
            key={code}
            code={code}
            label={SIGNAL_WORDS[code].label}
            value={value}
            onChange={onChange}
          />
        ))}
      </div>
      <OwnSignals value={value} onChange={onChange} />
      <WhyField
        value={value.why}
        onChange={(why) => {
          onChange({ ...value, why });
        }}
      />
    </Part>
  );
}
