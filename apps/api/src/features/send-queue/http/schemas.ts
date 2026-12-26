/** What the waiting emails' route answers (CR-202). */
import { SEND_QUEUE_MAX } from "@ce/core/constants";
import { z } from "@hono/zod-openapi";
import { SCHEDULED_STATES } from "../schedule.ts";
import { isTimeZone } from "../../sequences/window.ts";

export const WAITS_FOR = Object.freeze(["gap", "daily_cap", "window", "paused"] as const);

export const waitingEmailSchema = z
  .object({
    enrollmentId: z.string(),
    sequenceId: z.string(),
    campaignId: z.string().nullable(),
    campaignName: z.string().nullable(),
    name: z.string().nullable(),
    email: z.string(),
    timeZone: z.string().openapi({
      description: "The recipient's time zone: their emails go out in its send window.",
    }),
    mailboxId: z.string(),
    mailboxAddress: z.string(),
    step: z
      .number()
      .int()
      .positive()
      .openapi({ description: "Which email of the sequence, from 1." }),
    waitsFor: z.enum(WAITS_FOR).openapi({
      description:
        "`gap`: it is next, after the gap between emails. `daily_cap`: the mailbox's daily limit. " +
        "`window`: the send window in the recipient's time zone. `paused`: until sending is resumed.",
    }),
    expectedAt: z.number().int().nullable().openapi({
      description: "About when it should go (ms since the epoch); null while sending is paused.",
    }),
  })
  .openapi("WaitingEmail");

export const waitingEmailsSchema = z
  .object({
    items: z.array(waitingEmailSchema),
    complete: z.boolean().openapi({
      description:
        "False when the workspace has more running enrolments than SEND_QUEUE_MAX, so some may be missing.",
    }),
  })
  .openapi("WaitingEmails");

const scheduledPersonSchema = z
  .object({
    enrollmentId: z.string(),
    campaignId: z.string().nullable(),
    campaignName: z.string().nullable(),
    sequenceId: z.string(),
    name: z.string().nullable(),
    email: z.string(),
    timeZone: z.string().openapi({
      description: "The recipient's time zone: their emails go out in its send window.",
    }),
    emails: z.array(
      z.object({
        step: z.number().int().positive().openapi({
          description: "Which email of the sequence, from 1.",
        }),
        state: z.enum(SCHEDULED_STATES).openapi({
          description:
            "`sent`: it left. `due`: it waits its turn. `planned`: not due yet. `held`: due, and its mailbox cannot send.",
        }),
        at: z.number().int().nullable().openapi({
          description: "When it left or should leave (ms since the epoch); null while it is held.",
        }),
      }),
    ),
  })
  .openapi("ScheduledPerson");

export const sendScheduleSchema = z
  .object({
    items: z.array(scheduledPersonSchema),
    paused: z.boolean().openapi({ description: "Whether all sending of the workspace is paused." }),
    complete: z.boolean().openapi({
      description:
        "False when the workspace has more running enrolments than SEND_QUEUE_MAX, so some are missing.",
    }),
  })
  .openapi("SendSchedule");

export const estimateQuerySchema = z.object({
  campaignId: z.string().min(1).max(64),
  count: z.coerce.number().int().min(1).max(SEND_QUEUE_MAX).openapi({
    description: "How many people would be approved into the campaign now.",
  }),
  timeZone: z.string().refine(isTimeZone, "not an IANA time zone").openapi({
    description: "The time zone to reckon their send window in.",
  }),
});

export const estimateSchema = z
  .object({
    firstAt: z.number().int().nullable().openapi({
      description:
        "About when the first of them should get their first email; null when no mailbox of the campaign can send.",
    }),
    lastAt: z.number().int().nullable(),
    sendingDays: z.number().int().nonnegative().openapi({
      description: "On how many days their first emails would go.",
    }),
    paused: z.boolean().openapi({
      description:
        "Whether the workspace has paused all sending; there is no time to give until it resumes.",
    }),
  })
  .openapi("SendEstimate");
