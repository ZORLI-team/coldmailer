/**
 * Rendering a template with its values (AC-F024-2): data slots from the
 * contact's and company's facts, AI slots from the angle writer. A required
 * slot whose value is missing or blank fails the whole render with
 * `template.slot_empty`, naming every such slot, so nothing half-filled is
 * ever sent. An optional slot without a value renders as nothing. The
 * subject is one line: line breaks in its values become spaces.
 */
import { AppError } from "../errors/index.ts";
import { TEMPLATE_ERRORS } from "./errors.ts";
import { parseTemplate, slotKey, type TemplatePart } from "./syntax.ts";

export interface TemplateText {
  readonly subject: string;
  readonly body: string;
}

/** Slot values by name; null or blank means empty. */
export type SlotValues = Readonly<Record<string, string | null | undefined>>;

export interface TemplateValues {
  readonly data?: SlotValues;
  readonly ai?: SlotValues;
}

export interface RenderedText {
  readonly subject: string;
  readonly text: string;
}

function valueOf(part: Extract<TemplatePart, { type: "slot" }>, values: TemplateValues) {
  const value = (part.kind === "ai" ? values.ai : values.data)?.[part.name];
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function fill(parts: readonly TemplatePart[], values: TemplateValues, empty: Set<string>): string {
  let out = "";
  for (const part of parts) {
    if (part.type === "text") {
      out += part.text;
      continue;
    }
    const value = valueOf(part, values);
    if (value === null && part.required) empty.add(slotKey(part));
    out += value ?? "";
  }
  return out;
}

/** The subject and body with every slot filled; throws `template.slot_empty` or `template.invalid`. */
export function renderTemplate(template: TemplateText, values: TemplateValues): RenderedText {
  const subjectParts = parseTemplate(template.subject, "subject");
  const bodyParts = parseTemplate(template.body, "body");
  const empty = new Set<string>();
  const subject = fill(subjectParts, values, empty)
    .replace(/\s*[\r\n]+\s*/g, " ")
    .trim();
  const text = fill(bodyParts, values, empty);
  if (empty.size > 0)
    throw new AppError(TEMPLATE_ERRORS.slotEmpty, { details: { slots: [...empty] } });
  return { subject, text };
}
