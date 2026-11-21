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

export function CopyValue({ value, name }: { value: string; name: string }) {
  return (
    <div className="ce-wizard__copy">
      <code>{value}</code>
      <Button
        aria-label={wt("copy.named", { name })}
        onClick={() => {
          copyText(value);
        }}
      >
        {wt("copy")}
      </Button>
    </div>
  );
}
