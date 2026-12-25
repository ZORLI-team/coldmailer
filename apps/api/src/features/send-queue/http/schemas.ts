/** What the waiting emails' route answers (CR-202). */
import { z } from "@hono/zod-openapi";

export const WAITS_FOR = Object.freeze(["gap", "daily_cap", "window", "paused"] as const);

export const waitingEmailSchema = z
  .object({
    enrollmentId: z.string(),
    sequenceId: z.string(),
    campaignId: z.string().nullable(),
    campaignName: z.string().nullable(),
    name: z.string().nullable(),
    email: z.string(),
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
