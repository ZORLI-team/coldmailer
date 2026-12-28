/**
 * Which email a test sends: a short message, or one of a sequence's emails
 * with sample values. Shared by "Send me a test" (CR-163) and the placement
 * test (CR-252).
 */
import { Field, Input, RadioGroup, RadioGroupItem } from "@ce/ui";
import { useId, useState } from "react";
import { mxw } from "../../components/messages.ts";
import { useTestSequences } from "../queries.ts";

const SHORT = "short";
const FIRST = "1";

export function useTestChoice() {
  const [what, setWhat] = useState(SHORT);
  const [position, setPosition] = useState(FIRST);
  const sequences = useTestSequences();
  return {
    what,
    setWhat,
    position,
    setPosition,
    sequences: sequences.data?.items ?? [],
    error: sequences.error,
    /** The choice as the API takes it. */
    body: what === SHORT ? {} : { sequenceId: what, position: Number(position) },
  };
}

export function TestChoiceFields({ choice }: { choice: ReturnType<typeof useTestChoice> }) {
  const whatId = useId();
  return (
    <>
      <div className="ce-field">
        <span id={whatId}>{mxw("mailboxes.test.what")}</span>
        <RadioGroup aria-labelledby={whatId} value={choice.what} onValueChange={choice.setWhat}>
          <RadioGroupItem value={SHORT} label={mxw("mailboxes.test.short")} />
          {choice.sequences.map((sequence) => (
            <RadioGroupItem key={sequence.id} value={sequence.id} label={sequence.name} />
          ))}
        </RadioGroup>
      </div>
      {choice.what === SHORT ? null : (
        <Field label={mxw("mailboxes.test.position")} hint={mxw("mailboxes.test.positionHint")}>
          <Input
            type="number"
            min={FIRST}
            step={FIRST}
            required
            value={choice.position}
            onChange={(event) => {
              choice.setPosition(event.target.value);
            }}
          />
        </Field>
      )}
    </>
  );
}
