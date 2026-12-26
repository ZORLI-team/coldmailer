/**
 * A long value to copy, such as an address (T-095, CR-114; board Review's
 * fix "truncate the middle of long values with the full value on Copy;
 * Copy is beside it, never wrapped"): the start and the end of the value
 * stay visible with an ellipsis between them, screen readers read it whole,
 * and Copy puts the whole value on the clipboard. The design system has no
 * copy icon, so Copy is a short button named for what it copies.
 */
import { Button, toast } from "@ce/ui";
import { useId } from "react";
import { fillMessage } from "../messages/fill.ts";
import words from "./copy-value.json";

/** How many characters of the end stay visible, so "/mcp" and the host's end show. */
const TAIL_LENGTH = 16;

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

export interface CopyValueProps {
  value: string;
  /** What the value is, shown above it. */
  label: string;
  /** The button's words, its full name and what follows, where the usual ones do not fit. */
  copy?: string;
  copyName?: string;
  copied?: string;
  copyFailed?: string;
}

export function CopyValue({
  value,
  label,
  copy = words.copy,
  copyName = fillMessage(words.named, { label }),
  copied = words.copied,
  copyFailed = words.failed,
}: CopyValueProps) {
  const labelId = useId();
  const cut = Math.max(0, value.length - TAIL_LENGTH);
  return (
    <div className="ce-copy">
      <span id={labelId} className="ui-label">
        {label}
      </span>
      <div className="ce-copy__box" role="group" aria-labelledby={labelId}>
        <code className="ce-copy__value" title={value}>
          <span className="sr-only">{value}</span>
          <span className="ce-copy__head" aria-hidden="true">
            {value.slice(0, cut)}
          </span>
          <span className="ce-copy__tail" aria-hidden="true">
            {value.slice(cut)}
          </span>
        </code>
        <Button
          variant="secondary"
          className="ce-copy__button"
          aria-label={copyName}
          onClick={() => {
            copyText(value, copied, copyFailed);
          }}
        >
          {copy}
        </Button>
      </div>
    </div>
  );
}
