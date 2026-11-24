/**
 * One part of a persona in the editor, as design/screens/Persona.dc.html
 * shows it: its heading, what it holds, and the why note under it.
 */
import { useId, type ReactNode } from "react";
import { pew, type PersonasWord } from "./messages.ts";

export function Part({
  legend,
  hint,
  children,
}: {
  legend: PersonasWord;
  hint: PersonasWord;
  children: ReactNode;
}) {
  const hintId = useId();
  return (
    <fieldset className="ce-persona__part" aria-describedby={hintId}>
      <legend className="ui-title">{pew(legend)}</legend>
      <span id={hintId} className="ce-field__hint">
        {pew(hint)}
      </span>
      {children}
    </fieldset>
  );
}
