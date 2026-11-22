/**
 * A step's template as the prospect will read it, in the Letter family,
 * with each slot shown as a LetterSlot chip ("opener", "first name")
 * instead of its braces: the read-only view of a step.
 */
import { Letter } from "@ce/ui";
import { Fragment } from "react";
import { SlotText } from "./slot-text.tsx";

export function StepText({ subject, body }: { subject: string | null; body: string }) {
  return (
    <Letter subject={subject === null ? undefined : <SlotText text={subject} />}>
      {body.split(/\n{2,}/).map((paragraph, index) => (
        <p key={index}>
          {paragraph.split("\n").map((line, row) => (
            <Fragment key={row}>
              {row === 0 ? null : <br />}
              <SlotText text={line} />
            </Fragment>
          ))}
        </p>
      ))}
    </Letter>
  );
}
