/**
 * Header rules (docs/REFERENCE.md, Triage step 1; AC-F027-1), run before any
 * model call: a delivery status report is a bounce and never reaches a
 * model; `Auto-Submitted` (other than `no`), `X-Autoreply`, `X-Autorespond`
 * and `Precedence: auto_reply, bulk or junk` mark an automatic reply; mail
 * to the mailto form of List-Unsubscribe (subject "unsubscribe") is an
 * unsubscribe. An automatic reply may still be an absence notice: the
 * classifier is then asked only whether it is one, and when it says the
 * person is back (AC-F027-1 keeps the label to `auto_reply` or
 * `out_of_office`).
 */
import { isMailtoUnsubscribe } from "../suppression/index.ts";

export type HeaderVerdict = "bounce" | "auto_reply" | "unsubscribe";

/** Header names lower case, each with its values in order. */
export type MailHeaders = ReadonlyMap<string, readonly string[]>;

const AUTO_PRECEDENCE = new Set(["auto_reply", "bulk", "junk"]);

function valuesOf(headers: MailHeaders, name: string): string[] {
  return (headers.get(name) ?? []).map((value) => value.trim().toLowerCase());
}

/** True when the headers say a program, not a person, wrote the message. */
export function isAutomatic(headers: MailHeaders): boolean {
  if (valuesOf(headers, "auto-submitted").some((value) => value !== "" && value !== "no"))
    return true;
  if (headers.has("x-autoreply") || headers.has("x-autorespond")) return true;
  return valuesOf(headers, "precedence").some((value) => AUTO_PRECEDENCE.has(value));
}

export interface RuleInput {
  /** The inbound sync found a delivery status report (`message.stored`'s `bounce`). */
  readonly bounce: boolean;
  readonly headers: MailHeaders;
  readonly subject: string;
}

/** What the headers alone say, or null when the classifier must read the text. */
export function headerVerdict(input: RuleInput): HeaderVerdict | null {
  if (input.bounce) return "bounce";
  // Mail clients send the mailto unsubscribe themselves, often marked
  // Auto-Submitted: it is still the person's request (CR-139).
  if (isMailtoUnsubscribe(input.subject)) return "unsubscribe";
  if (isAutomatic(input.headers)) return "auto_reply";
  return null;
}
