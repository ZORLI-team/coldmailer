/**
 * One part of a persona in the editor, as design/screens/Persona.dc.html
 * shows it: its heading, what it holds, and the why note under it.
 */
import { useId, type ReactNode } from "react";
import { t, type MessageKey } from "../../../messages/index.ts";

export function Part({
  legend,
  hint,
  children,
}: {
  legend: MessageKey;
  hint: MessageKey;
  children: ReactNode;
}) {
  const hintId = useId();
  return (
    <fieldset className="ce-persona__part" aria-describedby={hintId}>
      <legend className="ui-title">{t(legend)}</legend>
      <span id={hintId} className="ce-field__hint">
        {t(hint)}
      </span>
      {children}
    </fieldset>
  );
}
