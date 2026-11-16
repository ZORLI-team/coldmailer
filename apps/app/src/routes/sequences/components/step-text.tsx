/**
 * A step's template as the prospect will read it, in the Letter family,
 * with each slot shown as a LetterSlot chip ("opener", "first name")
 * instead of its braces: the read-only view of a step.
 */
import { Letter, LetterSlot } from "@ce/ui";
import { Fragment } from "react";
import { t } from "../../../messages/index.ts";
import { slotLabel } from "./slots.ts";

const SLOT = /\{\{(ai:)?([a-z][a-z0-9_]*)\??\}\}/g;

function withSlots(text: string) {
  const parts: React.ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(SLOT)) {
    const at = match.index;
    parts.push(text.slice(last, at));
    const name = slotLabel({ name: match[2] ?? "" });
    parts.push(
      <LetterSlot key={at}>
        {match[1] === undefined ? name : t("sequences.slot.ai", { name })}
      </LetterSlot>,
    );
    last = at + match[0].length;
  }
  parts.push(text.slice(last));
  return parts;
}

export function StepText({ subject, body }: { subject: string | null; body: string }) {
  return (
    <Letter subject={subject === null ? undefined : <>{withSlots(subject)}</>}>
      {body.split(/\n{2,}/).map((paragraph, index) => (
        <p key={index}>
          {paragraph.split("\n").map((line, row) => (
            <Fragment key={row}>
              {row === 0 ? null : <br />}
              {withSlots(line)}
            </Fragment>
          ))}
        </p>
      ))}
    </Letter>
  );
}
