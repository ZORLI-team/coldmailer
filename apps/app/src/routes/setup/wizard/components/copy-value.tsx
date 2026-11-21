/**
 * A value the admin pastes into another console (T-091): the exact value,
 * from this deployment's own addresses, with a Copy button.
 */
import { Button, toast } from "@ce/ui";
import { wt } from "./messages.ts";

export function copyText(text: string): void {
  // The clipboard exists only on secure pages (https, or localhost).
  if (!("clipboard" in navigator)) {
    toast(wt("copyFailed"));
    return;
  }
  void navigator.clipboard.writeText(text).then(
    () => {
      toast(wt("copied"));
    },
    () => {
      toast(wt("copyFailed"));
    },
  );
}

export interface CopyValueProps {
  value: string;
  name: string;
  /** Marks the field as the one to act on, described by the element with this id. */
  attention?: string;
}

export function CopyValue({ value, name, attention }: CopyValueProps) {
  return (
    <div
      className={
        attention === undefined ? "ce-wizard__copy" : "ce-wizard__copy ce-wizard__copy--attention"
      }
    >
      <code>{value}</code>
      <Button
        aria-label={wt("copy.named", { name })}
        {...(attention === undefined ? {} : { "aria-describedby": attention })}
        onClick={() => {
          copyText(value);
        }}
      >
        {wt("copy")}
      </Button>
    </div>
  );
}
