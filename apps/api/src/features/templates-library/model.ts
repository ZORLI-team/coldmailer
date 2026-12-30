/**
 * What a template in the shared library is (F-035). The instance's BuildBase
 * organisation keeps two Collections, offered to every workspace:
 *
 * - `persona-templates`: who to write to, with each part's why note;
 * - `sequence-templates`: the emails of a sequence and the days between them.
 *
 * Each record has the fields `name`, `description` (optional), `industry`
 * (optional: templates that share an industry are that industry's playbook),
 * `goal` (optional: the key of the goal it is for, such as `partner`)
 * and `content`: the persona's parts or the sequence's steps, as an object
 * or as JSON text, in the same shape the personas and sequences APIs take.
 * A part left out of a persona template is empty, a missing why note is
 * none, and a follow-up step without a subject replies in the first one's
 * thread. Content is checked with the personas' and sequences' own schemas,
 * so a template copies into a workspace only when it is something a person
 * could have saved there.
 */
import {
  ATTRIBUTE_KEY_MAX_CHARACTERS,
  PERSONA_TEXT_MAX_CHARACTERS,
  PERSONA_WHY_MAX_CHARACTERS,
  NAME_MAX_CHARACTERS,
} from "@ce/core/constants";
import { z } from "zod";
import { personaInputSchema } from "../personas/http/schemas.ts";
import { LIST_PARTS } from "../personas/index.ts";
import { sequenceInputSchema } from "../sequences/http/schemas.ts";

export const TEMPLATE_KINDS = Object.freeze(["persona", "sequence"] as const);
export type TemplateKind = (typeof TEMPLATE_KINDS)[number];

/** The BuildBase Collection each kind is kept in. */
export const TEMPLATE_COLLECTIONS: Readonly<Record<TemplateKind, string>> = Object.freeze({
  persona: "persona-templates",
  sequence: "sequence-templates",
});

const optionalText = (characters: number) =>
  z
    .string()
    .trim()
    .max(characters)
    .nullish()
    .transform((text) => (text === undefined || text === null || text === "" ? null : text));

const headerSchema = z.object({
  name: z.string().trim().min(1).max(NAME_MAX_CHARACTERS),
  description: optionalText(PERSONA_WHY_MAX_CHARACTERS),
  industry: optionalText(PERSONA_TEXT_MAX_CHARACTERS),
  /** The key of the goal it is for (CR-255); none: any. */
  goal: optionalText(ATTRIBUTE_KEY_MAX_CHARACTERS),
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** `content` as stored: an object, or the same as JSON text. */
function contentOf(value: unknown): unknown {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return value;
  }
}

const withWhy = (part: unknown) => (isRecord(part) ? { why: null, ...part } : part);

/** A persona template's parts with the empty ones filled in. */
function personaParts(value: unknown): unknown {
  if (!isRecord(value)) return value;
  const parts: Record<string, unknown> = { ...value };
  for (const key of LIST_PARTS) parts[key] = withWhy(parts[key] ?? { values: [] });
  const companies = { industries: [], employeesMin: null, employeesMax: null, locations: [] };
  parts.companies = withWhy({
    ...companies,
    ...(isRecord(value.companies) ? value.companies : {}),
  });
  parts.research = withWhy(parts.research ?? { pages: [] });
  return parts;
}

/** A sequence template's steps, follow-ups without a subject. */
function sequenceSteps(value: unknown): unknown {
  if (!isRecord(value) || !Array.isArray(value.steps)) return value;
  return {
    ...value,
    steps: value.steps.map((step: unknown, index) =>
      isRecord(step) && index > 0 ? { subject: null, ...step } : step,
    ),
  };
}

export const personaPartsSchema = personaInputSchema.omit({ name: true, offerId: true });
export const sequenceStepsSchema = sequenceInputSchema.omit({ name: true });

const personaContentSchema = z.preprocess(
  (value) => personaParts(contentOf(value)),
  personaPartsSchema,
);
const sequenceContentSchema = z.preprocess(
  (value) => sequenceSteps(contentOf(value)),
  sequenceStepsSchema,
);

export const personaTemplateSchema = headerSchema.extend({ content: personaContentSchema });
export const sequenceTemplateSchema = headerSchema.extend({ content: sequenceContentSchema });

type Header = z.infer<typeof headerSchema>;

export interface PersonaTemplate extends Header {
  readonly id: string;
  readonly kind: "persona";
  readonly persona: z.infer<typeof personaPartsSchema>;
}

export interface SequenceTemplate extends Header {
  readonly id: string;
  readonly kind: "sequence";
  readonly steps: z.infer<typeof sequenceStepsSchema>["steps"];
}

export type Template = PersonaTemplate | SequenceTemplate;

/** Where a template failed its check: the field paths, never the values. */
export type TemplateParse<T> =
  | { readonly ok: true; readonly template: T }
  | { readonly ok: false; readonly fields: readonly string[] };

function fieldsOf(error: z.ZodError): string[] {
  return [...new Set(error.issues.map((issue) => issue.path.join(".") || "(record)"))];
}

export function parsePersonaTemplate(
  id: string,
  data: Readonly<Record<string, unknown>>,
): TemplateParse<PersonaTemplate> {
  const parsed = personaTemplateSchema.safeParse(data);
  if (!parsed.success) return { ok: false, fields: fieldsOf(parsed.error) };
  const { content, ...header } = parsed.data;
  return { ok: true, template: { id, kind: "persona", ...header, persona: content } };
}

export function parseSequenceTemplate(
  id: string,
  data: Readonly<Record<string, unknown>>,
): TemplateParse<SequenceTemplate> {
  const parsed = sequenceTemplateSchema.safeParse(data);
  if (!parsed.success) return { ok: false, fields: fieldsOf(parsed.error) };
  const { content, ...header } = parsed.data;
  return { ok: true, template: { id, kind: "sequence", ...header, steps: content.steps } };
}
