/** Request and answer schemas of `/v1/sequences` and `/v1/enrollments` (F-032). */
import { sequences, enrollments } from "@ce/db";
import { z } from "@hono/zod-openapi";
import {
  SEQUENCE_STEP_DELAY_MAX_DAYS,
  SEQUENCE_STEPS_MAX,
  TEMPLATE_MAX_CHARACTERS,
} from "@ce/core/constants";
import { isReadableTemplate, SLOT_NAME_PATTERN } from "@ce/core/templates";
import { STOP_REASONS, PAUSE_REASONS } from "../events.ts";
import { isTimeZone } from "../window.ts";
import { NAME_MAX_CHARACTERS } from "@ce/core/constants";
import { idPattern } from "@ce/core/ids";
import { listAnswer, listQuery, itemFields, ANY_COLUMN } from "../../../http/lists/index.ts";
import { ENROLLMENTS, SEQUENCES } from "../store.ts";

const SEQUENCE_ID = idPattern("seq");
const ENROLLMENT_ID = idPattern("enr");
const MAILBOX_ID = idPattern("mbx");
const STATUSES = ["active", "paused", "stopped", "completed"] as const;

export const sequenceParamsSchema = z.object({ id: z.string().regex(SEQUENCE_ID) });
export const enrollmentParamsSchema = z.object({ id: z.string().regex(ENROLLMENT_ID) });
export const versionQuerySchema = z.object({
  version: z.coerce.number().int().positive().optional().openapi({
    description: "A version to read; the current one by default.",
  }),
});

const templateText = z
  .string()
  .max(TEMPLATE_MAX_CHARACTERS)
  .refine(isReadableTemplate, "slots are written {{name}}, {{name?}}, {{ai:name}} or {{ai:name?}}");

const stepSchema = z
  .strictObject({
    delayDays: z.number().int().min(0).max(SEQUENCE_STEP_DELAY_MAX_DAYS).openapi({
      description: "Days to wait after the step before (after enrolment, for the first email).",
    }),
    subject: templateText
      .refine((value) => !/[\r\n]/.test(value), "the subject is one line")
      .nullable()
      .openapi({
        description:
          "The first email's subject, with slots such as {{company}}. Follow-ups have none: they reply in the first email's thread.",
      }),
    body: templateText
      .refine((value) => value.trim() !== "", "the body is not empty")
      .openapi({
        description:
          "Plain text with slots: {{first_name}}, {{ai:opener}}, {{name?}} for optional ones.",
      }),
  })
  .openapi("SequenceStepInput");

const stepsSchema = z
  .array(stepSchema)
  .min(1)
  .max(SEQUENCE_STEPS_MAX)
  .refine((steps) => (steps[0]?.subject ?? "").trim() !== "", {
    error: "the first email needs a subject",
    path: [0, "subject"],
  })
  .refine((steps) => steps.slice(1).every((step) => step.subject === null), {
    error: "follow-ups reply in the first email's thread, so they have no subject",
  });

const name = z.string().trim().min(1).max(NAME_MAX_CHARACTERS);

export const sequenceInputSchema = z
  .strictObject({ name, steps: stepsSchema })
  .openapi("SequenceInput");

export const sequenceVersionInputSchema = z
  .strictObject({
    name,
    steps: stepsSchema,
    version: z.number().int().positive().openapi({
      description: "The version you edited; a newer one answers 409 `sequence.version_changed`.",
    }),
  })
  .openapi("SequenceVersionInput");

const slotValues = z.record(
  z.string().regex(SLOT_NAME_PATTERN),
  z.string().max(TEMPLATE_MAX_CHARACTERS).nullable(),
);

export const enrolInputSchema = z
  .strictObject({
    email: z.email().max(320),
    name: name.nullable().default(null).openapi({ description: "The name the To header carries." }),
    mailboxId: z.string().regex(MAILBOX_ID),
    timeZone: z.string().refine(isTimeZone, "not an IANA time zone").optional().openapi({
      description:
        "The prospect's IANA time zone, for the send window; the contact's stored one when left out. With neither, the enrolment is refused (`sequence.time_zone_needed`).",
      example: "Europe/Berlin",
    }),
    values: z
      .strictObject({ data: slotValues.default({}), ai: slotValues.default({}) })
      .default({ data: {}, ai: {} })
      .openapi({
        description: "Slot values: `data` such as first_name and company, `ai` such as opener.",
      }),
  })
  .openapi("EnrolmentInput");

const stepView = z.object({
  position: z.number().int().positive(),
  delayDays: z.number().int().nonnegative(),
  subject: z.string().nullable(),
  body: z.string(),
});

export const sequenceSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    version: z.number().int().positive(),
    /** The version these steps belong to. */
    stepsVersion: z.number().int().positive(),
    steps: z.array(stepView),
    createdAt: z.number().int(),
    updatedAt: z.number().int(),
    archivedAt: z
      .number()
      .int()
      .optional()
      .openapi({ description: "When it was archived; absent while it is not." }),
  })
  .openapi("Sequence");

export const sequenceSummarySchema = z
  .object({
    id: z.string(),
    name: z.string(),
    version: z.number().int().positive(),
    updatedAt: z.number().int(),
    archivedAt: z
      .number()
      .int()
      .optional()
      .openapi({ description: "When it was archived; absent while it is not." }),
  })
  .openapi("SequenceSummary");

export const sequencePageSchema = listAnswer("SequencePage", sequenceSummarySchema, z.string(), {
  countable: true,
});

export const SEQUENCE_FIELDS = itemFields(sequenceSummarySchema, { table: sequences });
export const sequencesQuerySchema = z.object(listQuery(SEQUENCES, SEQUENCE_FIELDS));

export const enrollmentSchema = z
  .object({
    id: z.string(),
    sequenceId: z.string(),
    sequenceVersion: z.number().int().positive(),
    mailboxId: z.string(),
    email: z.string(),
    name: z.string().nullable(),
    timeZone: z.string(),
    status: z.enum(STATUSES),
    pauseReason: z.enum(PAUSE_REASONS).nullable(),
    resumeAt: z.number().int().nullable(),
    stopReason: z.enum(STOP_REASONS).nullable(),
    stepsSent: z.number().int().nonnegative(),
    lastSentAt: z.number().int().nullable(),
    createdAt: z.number().int(),
    endedAt: z.number().int().nullable(),
    needsALook: z.boolean().openapi({
      description:
        "Its next step's message has been sending longer than SEND_STUCK_MINUTES: check the mailbox's Sent folder, then mark it sent or failed.",
    }),
    heldBy: z.enum(["draft", "paused"]).nullable().openapi({
      description:
        "In a list: its campaign is a draft or paused, so nothing goes to a running contact until it is launched or resumed; null otherwise.",
    }),
    nextAt: z.number().int().nullable().openapi({
      description:
        "In a list: when its next email is due, or its out-of-office pause ends (CR-204); null when nothing is due.",
    }),
  })
  .openapi("Enrolment");

export const enrollmentPageSchema = listAnswer("EnrolmentPage", enrollmentSchema, z.string(), {
  countable: true,
});

export const ENROLLMENT_FIELDS = itemFields(enrollmentSchema, {
  table: enrollments,
  columns: {
    email: ["address"],
    needsALook: ["stepsSent"],
    nextAt: [ANY_COLUMN],
    heldBy: ["sequenceId", "createdAt"],
  },
});
export const enrollmentsQuerySchema = z.object(listQuery(ENROLLMENTS, ENROLLMENT_FIELDS));
