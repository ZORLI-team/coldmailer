/**
 * The form of a task (CR-185): the fields an agent returns. A form is data a
 * workspace can change, not code. A field has a kind, may be required, may
 * need a source (a page and words copied from it), and may carry checks of
 * the workspace's own (words it must or must not hold, a number of words).
 */
import { z } from "zod";
import {
  TASK_FIELD_CHOICES_MAX,
  TASK_FIELDS_MAX,
  TASK_LABEL_MAX_CHARACTERS,
  TASK_NOTE_MAX_CHARACTERS,
  TASK_VALUE_MAX_CHARACTERS,
} from "../constants/index.ts";

export const TASK_FIELD_KINDS = Object.freeze([
  "text",
  "number",
  "link",
  "choice",
  "yes_no",
  "list",
  "table",
] as const);
export type TaskFieldKind = (typeof TASK_FIELD_KINDS)[number];

const label = z.string().trim().min(1).max(TASK_LABEL_MAX_CHARACTERS);
const labels = z.array(label).max(TASK_FIELD_CHOICES_MAX);

export const taskFieldSchema = z.strictObject({
  /** What the agent calls the field: `team_size`. */
  name: z
    .string()
    .max(TASK_LABEL_MAX_CHARACTERS)
    .regex(/^[a-z][a-z0-9_]*$/),
  /** What people read. */
  label,
  kind: z.enum(TASK_FIELD_KINDS),
  required: z.boolean(),
  /** Whether each answer names the page it is from and quotes it. */
  source: z.boolean(),
  /** What to put in it. */
  help: z.string().trim().max(TASK_NOTE_MAX_CHARACTERS).optional(),
  /** The choices of a `choice` field, or the columns of a `table`. */
  options: labels.optional(),
  /** The most words a text may have. */
  maxWords: z.number().int().positive().max(TASK_VALUE_MAX_CHARACTERS).optional(),
  /** Words the text must hold, each of them. */
  mustInclude: labels.optional(),
  /** Words the text must not hold. */
  mustNotInclude: labels.optional(),
});
export type TaskField = z.output<typeof taskFieldSchema>;

const NEEDS_OPTIONS: readonly TaskFieldKind[] = ["choice", "table"];

/** A form: 1 to TASK_FIELDS_MAX fields, each name once; a choice or a table says what it offers. */
export const taskFormSchema = z
  .array(taskFieldSchema)
  .min(1)
  .max(TASK_FIELDS_MAX)
  .superRefine((fields, context) => {
    const seen = new Set<string>();
    fields.forEach((field, index) => {
      if (seen.has(field.name))
        context.addIssue({ code: "custom", path: [index, "name"], message: "used twice" });
      seen.add(field.name);
      if (NEEDS_OPTIONS.includes(field.kind) && (field.options ?? []).length === 0)
        context.addIssue({ code: "custom", path: [index, "options"], message: "missing" });
    });
  });

export type TaskCell = string | number | null;
export type TaskValue = string | number | boolean | string[] | Record<string, TaskCell>[];

/** One field as an agent, or a person, returns it. */
export interface TaskAnswerInput {
  readonly name: string;
  readonly value?: unknown;
  /** The page the answer is from, and words copied exactly from it. */
  readonly source_url?: string | undefined;
  readonly quote?: string | undefined;
  /** The answer was looked for and is not to be found. */
  readonly not_found?: boolean | undefined;
}

/** An accepted answer, as it is kept. */
export interface TaskAnswer {
  /** Null when it was not to be found. */
  readonly value: TaskValue | null;
  readonly sourceUrl: string | null;
  readonly quote: string | null;
  /** Whether Zorli found the quote on its page, or opened the link; null when there was nothing to check. */
  readonly checked: boolean | null;
}
export type TaskAnswers = Readonly<Record<string, TaskAnswer>>;
