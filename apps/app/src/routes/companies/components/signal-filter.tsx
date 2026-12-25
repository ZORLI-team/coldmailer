/**
 * The site signal filter of the companies list (CR-141): one signal their
 * pages show ("Has a Google Ads tag") and one they were read for and did not
 * show ("No online booking seen"), each "Any" by default. Labels come from
 * `components/site-signals/labels.ts`, the words of the API's catalog; the
 * workspace's own signals (CR-180) follow by the names people gave them.
 */
import { Field, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ce/ui";
import { cow } from "./messages.ts";
import { useOwnSignals } from "../../../components/site-signals/own-queries.ts";
import type { SignalChoice } from "../queries.ts";
import { SIGNAL_CODES, SIGNAL_WORDS } from "../../../components/site-signals/labels.ts";

const ANY = "any";

function SignalSelect(props: {
  label: string;
  value: string | null;
  absent: boolean;
  onChange: (value: string | null) => void;
}) {
  const own = useOwnSignals().data?.items ?? [];
  return (
    <Field inline label={props.label}>
      {(wiring) => (
        <Select
          value={props.value ?? ANY}
          onValueChange={(value) => {
            props.onChange(value === ANY ? null : value);
          }}
        >
          <SelectTrigger className="ce-companies__signal-select" {...wiring}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ANY}>{cow("companies.signals.any")}</SelectItem>
            {SIGNAL_CODES.map((code) => (
              <SelectItem key={code} value={code}>
                {props.absent ? SIGNAL_WORDS[code].absentLabel : SIGNAL_WORDS[code].label}
              </SelectItem>
            ))}
            {own.map(({ id, name }) => (
              <SelectItem key={id} value={id}>
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </Field>
  );
}

export function SignalFilter(props: {
  value: SignalChoice;
  onChange: (value: SignalChoice) => void;
}) {
  const { value, onChange } = props;
  return (
    <div className="ce-companies__signals" role="group" aria-label={cow("companies.signals.group")}>
      <SignalSelect
        label={cow("companies.signals.seen")}
        value={value.signal}
        absent={false}
        onChange={(signal) => {
          onChange({ ...value, signal });
        }}
      />
      <SignalSelect
        label={cow("companies.signals.notSeen")}
        value={value.withoutSignal}
        absent
        onChange={(withoutSignal) => {
          onChange({ ...value, withoutSignal });
        }}
      />
    </div>
  );
}
