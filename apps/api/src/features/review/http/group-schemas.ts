/** What the API of first emails approved in groups takes and answers (CR-185). */
import { z } from "@hono/zod-openapi";
import {
  EMAIL_GROUP_MAX,
  EMAIL_GROUP_SAMPLE,
  TASK_LABEL_MAX_CHARACTERS,
  TASK_NOTE_MAX_CHARACTERS,
} from "@ce/core/constants";
import { EMAIL_GROUP_STATUSES } from "@ce/core/events";
import { idPattern, idSchema } from "@ce/core/ids";

const id = (prefix: Parameters<typeof idSchema>[0]) => idSchema(prefix).openapi({ type: "string" });

export const groupParamsSchema = z.object({
  // A pattern, not a custom check: agents read what the id looks like (CR-224).
  id: z
    .string()
    .regex(idPattern("egr"))
    .openapi({ param: { name: "id", in: "path" } }),
});

const writtenWith = z.string().openapi({
  description:
    "What the emails were written with: `write_first_email.v3` for version 3 of the agents' task type.",
});

const summary = {
  id: z.string(),
  status: z.enum(EMAIL_GROUP_STATUSES).openapi({
    description:
      "`reading` the sample; `approving` the rest, then `approved`; `stopped`, and perhaps `sent_back` to be written again; `undoing`, then `undone`.",
  }),
  campaignId: z.string(),
  campaignName: z.string(),
  writtenWith,
  emails: z.number().int(),
  startedAt: z.number().int(),
};

export const groupsSchema = z
  .object({
    possible: z
      .array(
        z.object({
          campaignId: z.string(),
          campaignName: z.string(),
          writtenWith,
          emails: z.number().int(),
        }),
      )
      .openapi({ description: "The emails that wait and passed every check, by campaign." }),
    groups: z.array(z.object(summary)).openapi({ description: "The newest groups, newest first." }),
  })
  .openapi("EmailGroups");

const line = z.object({
  contactId: z.string(),
  runId: z.string(),
  contactName: z.string().nullable(),
  companyName: z.string(),
  state: z.enum(["waiting", "approved", "approved_together", "rejected", "left"]),
  why: z.string().nullable().openapi({
    description:
      "Why it left the group: an error code, or `changed`. It waits for its own approval.",
  }),
});

export const groupSchema = z
  .object({
    ...summary,
    stopReason: z.enum(["rejected", "by_person", "campaign"]).nullable(),
    note: z.string().nullable(),
    startedBy: z.string(),
    decidedBy: z.string().nullable(),
    decidedAt: z.number().int().nullable(),
    counts: z.object({
      toRead: z.number().int().openapi({ description: "Emails of the sample still to approve." }),
      read: z.number().int().openapi({ description: "Emails read and approved one by one." }),
      edited: z.number().int().openapi({ description: "Of the sample, changed before approval." }),
      rest: z
        .number()
        .int()
        .openapi({ description: "Emails that wait and are not in the sample." }),
      approvedTogether: z.number().int(),
      left: z.number().int(),
      unsent: z.number().int().openapi({ description: "Approved emails that are not sent yet." }),
    }),
    mayApproveRest: z.boolean(),
    maySendBack: z.boolean(),
    mayUndo: z.boolean(),
    sample: z.array(line).openapi({ description: "The emails to read, picked at random." }),
    left: z.array(line).openapi({ description: "The emails that left the group, with why." }),
  })
  .openapi("EmailGroup");

export const startGroupSchema = z
  .strictObject({
    campaignId: id("cmp"),
    writtenWith: z.string().min(1).max(TASK_LABEL_MAX_CHARACTERS),
    sampleSize: z
      .number()
      .int()
      .min(EMAIL_GROUP_SAMPLE)
      .max(EMAIL_GROUP_MAX)
      .optional()
      .openapi({
        description: `How many emails to read; left out, ${String(EMAIL_GROUP_SAMPLE)}. A smaller group is read whole.`,
      }),
  })
  .openapi("StartEmailGroupInput");

export const approveRestSchema = z
  .strictObject({
    editsOnlyThere: z.boolean().optional().openapi({
      description:
        "Says that what was changed in the sample is only for those emails. Needed when one was changed; else stop the group.",
    }),
  })
  .openapi("ApproveRestInput");

const note = z.string().trim().max(TASK_NOTE_MAX_CHARACTERS);
export const stopGroupSchema = z
  .strictObject({ note: note.optional() })
  .openapi("StopEmailGroupInput");
export const sendBackSchema = z
  .strictObject({
    note: note.min(1).openapi({ description: "What to change; the agents read it in the task." }),
  })
  .openapi("SendBackEmailGroupInput");
