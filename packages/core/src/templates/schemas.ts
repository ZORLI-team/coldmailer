/**
 * What a stored template and signature hold, parsed at every boundary
 * (CL-CODE-04). A template's subject and body are checked for slot syntax
 * when saved, so a broken one never reaches the send path.
 */
import {
  NAME_MAX_CHARACTERS,
  SIGNATURE_MAX_CHARACTERS,
  TEMPLATE_MAX_CHARACTERS,
} from "../constants/index.ts";
import { z } from "zod";
import { isAppError } from "../errors/index.ts";
import { parseTemplate } from "./syntax.ts";

/** What a template is for: a sequence's first email, a follow-up step, or a reply. */
export const TEMPLATE_PURPOSES = Object.freeze(["first_email", "follow_up", "reply"] as const);
export type TemplatePurpose = (typeof TEMPLATE_PURPOSES)[number];

function readable(source: string): boolean {
  try {
    parseTemplate(source);
    return true;
  } catch (error) {
    if (isAppError(error)) return false;
    throw error;
  }
}

const templateText = z
  .string()
  .max(TEMPLATE_MAX_CHARACTERS)
  .refine(readable, "slots are written {{name}}, {{name?}}, {{ai:name}} or {{ai:name?}}");

export const templateInputSchema = z.strictObject({
  name: z.string().trim().min(1).max(NAME_MAX_CHARACTERS),
  purpose: z.enum(TEMPLATE_PURPOSES),
  subject: templateText.refine((value) => !/[\r\n]/.test(value), "the subject is one line"),
  body: templateText.refine((value) => value.trim() !== "", "the body is not empty"),
});
export type TemplateInput = z.infer<typeof templateInputSchema>;

export const signatureTextSchema = z.string().max(SIGNATURE_MAX_CHARACTERS);
