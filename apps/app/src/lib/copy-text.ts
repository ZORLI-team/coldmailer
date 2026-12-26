/** Puts a text on the clipboard and says whether it was copied. The clipboard exists only on secure pages. */
import { toast } from "@ce/ui";

export function copyText(text: string, copied: string, failed: string): void {
  const clipboard = typeof navigator === "undefined" ? undefined : navigator.clipboard;
  if (clipboard === undefined) {
    toast(failed);
    return;
  }
  void clipboard.writeText(text).then(
    () => {
      toast(copied);
    },
    () => {
      toast(failed);
    },
  );
}
