/**
 * A secret shown once (AC-F048-1, AC-F048-3): a new endpoint's signing
 * secret or a new API key, with a button to copy it, until the person
 * says they have saved it. It is never shown again.
 */
import { Button, Notice } from "@ce/ui";
import { CopyValue } from "../../../../components/copy-value.tsx";
import { dvw } from "./messages.ts";

export interface ShownOnceProps {
  title: string;
  label: string;
  value: string;
  onDone: () => void;
}

export function ShownOnce({ title, label, value, onDone }: ShownOnceProps) {
  return (
    <Notice title={title} role="status">
      <span>{dvw("developers.shownOnce")}</span>
      <CopyValue label={label} value={value} />
      <div className="ce-app-form__actions">
        <Button variant="secondary" onClick={onDone}>
          {dvw("developers.saved")}
        </Button>
      </div>
    </Notice>
  );
}
