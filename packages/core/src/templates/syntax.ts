/**
 * Template slot syntax (F-024). A template is plain text with named slots:
 *
 *   {{first_name}}     a data slot, required (the contact's or company's facts)
 *   {{company?}}       a data slot that may be empty
 *   {{ai:opener}}      an AI slot, required (written per contact by the angle writer, F-040)
 *   {{ai:ps?}}         an AI slot that may be empty
 *
 * Names are snake_case. Anything else between `{{` and `}}`, or a `{{`
 * without its `}}`, makes the template invalid, so a typo never reaches a
 * prospect as a literal brace.
 */
import { AppError, isAppError } from "../errors/index.ts";
import { TEMPLATE_ERRORS } from "./errors.ts";

export const SLOT_KINDS = Object.freeze(["data", "ai"] as const);
export type SlotKind = (typeof SLOT_KINDS)[number];

/** A slot name: lower-case snake_case, starting with a letter. */
export const SLOT_NAME_PATTERN = /^[a-z][a-z0-9_]*$/;
const SLOT = /^\s*(?:(ai):)?([a-z][a-z0-9_]*)(\?)?\s*$/;
const OPEN = "{{";
const CLOSE = "}}";

export interface Slot {
  readonly kind: SlotKind;
  readonly name: string;
  readonly required: boolean;
}

export type TemplatePart =
  { readonly type: "text"; readonly text: string } | ({ readonly type: "slot" } & Slot);

/** The text and slots of `source`, in order; throws `template.invalid` on a malformed slot. */
export function parseTemplate(source: string, field = "body"): TemplatePart[] {
  const parts: TemplatePart[] = [];
  let at = 0;
  while (at < source.length) {
    const open = source.indexOf(OPEN, at);
    if (open < 0) {
      parts.push({ type: "text", text: source.slice(at) });
      break;
    }
    if (open > at) parts.push({ type: "text", text: source.slice(at, open) });
    const close = source.indexOf(CLOSE, open + OPEN.length);
    const match = close < 0 ? null : SLOT.exec(source.slice(open + OPEN.length, close));
    if (close < 0 || match === null)
      throw new AppError(TEMPLATE_ERRORS.invalid, { details: { field, position: open } });
    parts.push({
      type: "slot",
      kind: match[1] === "ai" ? "ai" : "data",
      name: match[2] ?? "",
      required: match[3] !== "?",
    });
    at = close + CLOSE.length;
  }
  return parts;
}

/** Whether `source` parses as a template (every `{{` a well-formed slot). */
export function isReadableTemplate(source: string): boolean {
  try {
    parseTemplate(source);
    return true;
  } catch (error) {
    if (isAppError(error)) return false;
    throw error;
  }
}

/** The distinct slots of the given template texts; a slot required anywhere is required. */
export function slotsOf(...sources: readonly string[]): Slot[] {
  const found = new Map<string, Slot>();
  for (const source of sources)
    for (const part of parseTemplate(source)) {
      if (part.type !== "slot") continue;
      const key = slotKey(part);
      const seen = found.get(key);
      found.set(key, {
        kind: part.kind,
        name: part.name,
        required: part.required || (seen?.required ?? false),
      });
    }
  return [...found.values()];
}

/** `first_name` for a data slot, `ai:opener` for an AI slot. */
export function slotKey(slot: Pick<Slot, "kind" | "name">): string {
  return slot.kind === "ai" ? `ai:${slot.name}` : slot.name;
}
