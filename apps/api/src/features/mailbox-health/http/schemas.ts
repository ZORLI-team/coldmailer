/** Answer schemas of the Mailboxes screen's routes (T-040). */
import { z } from "@hono/zod-openapi";
import { BOUNCE_PAUSE_MIN_HIGHEST } from "@ce/core/constants";
import { PAUSE_REASONS } from "../../../objects/mailbox-coordinator/pacing/index.ts";
import { HEALTH_STATUSES } from "../health.ts";

const ownLimits = {
  pauseRate: z.number().min(0).max(1).nullable().openapi({
    description: "Its own bounce rate, a share of sends; null follows the workspace's.",
    example: 0.03,
  }),
  pauseMin: z.number().int().min(1).max(BOUNCE_PAUSE_MIN_HIGHEST).nullable().openapi({
    description: "Its own fewest bounces; null follows the workspace's.",
    example: 3,
  }),
};

export const saveBounceLimitsSchema = z.strictObject(ownLimits).openapi("SaveBounceLimits");

export const mailboxHealthSchema = z
  .object({
    id: z.string(),
    address: z.string(),
    displayName: z.string().nullable(),
    provider: z.enum(["google", "microsoft", "smtp"]).openapi({
      description:
        "`microsoft` only for a mailbox connected before CR-146, which can only be removed.",
    }),
    visibility: z.enum(["personal", "shared"]),
    mine: z.boolean().openapi({ description: "The viewer connected it." }),
    access: z.enum(["full", "metadata"]).openapi({
      description:
        "`full` for your own and shared mailboxes; `metadata` for a member's private mailbox an Owner or Admin may only know of (its health and counts).",
    }),
    status: z.enum(HEALTH_STATUSES).openapi({
      description:
        "`connected`; `degraded` (token refreshes keep failing); `reconnect_needed` (its owner must reconnect it, its sends are paused); `awaiting_transfer` (its owner left); `stopped`.",
    }),
    sending: z.object({
      paused: z.boolean().openapi({
        description: "Its sends are paused until a person resumes them.",
      }),
      pauseReason: z.enum(PAUSE_REASONS).nullable().openapi({
        description:
          "Why: too many bounces (`bounce_rate`), too many emails refused by spam filters (`refusal_rate`), too many reported as spam (`complaint_rate`), or a person (`manual`).",
      }),
      pausedAt: z.number().int().nullable(),
      slotsToday: z.number().int().nonnegative(),
      dailyCap: z.number().int().nonnegative().openapi({ description: "Today's cap on the ramp." }),
      warmedCap: z.number().int().nonnegative(),
      rampStepPerDay: z.number().int().nonnegative(),
      warming: z.boolean().openapi({ description: "Today's cap is still below the warmed cap." }),
      bounces: z.object({
        sent: z.number().int().nonnegative(),
        bounced: z.number().int().nonnegative(),
        rate: z.number().min(0),
      }),
      refused: z.number().int().nonnegative().openapi({
        description: "Of the same sends, how many a spam filter or sender rule turned down.",
      }),
      complaints: z.number().int().nonnegative().openapi({
        description: "Of the same sends, how many a provider reported as marked spam.",
      }),
      pauseRate: z.number().min(0).max(1).openapi({
        description:
          "A bounce rate above this, from `pauseMin` bounces on, pauses it: its own, or the workspace's.",
      }),
      pauseMin: z.number().int().positive().openapi({
        description: "Fewer bounces than this never pause it: its own, or the workspace's.",
      }),
      ownLimits: z.object(ownLimits).openapi({
        description: "The bounce limits set for this mailbox alone (CR-183).",
      }),
      domain: z.enum(["pending", "passing", "failing", "not_added"]).openapi({
        description:
          "Its sending domain: `passing` lets it send; `pending`, `failing` or `not_added` pauses its sends until the domain's checks pass.",
      }),
    }),
    reading: z
      .object({
        lastReadAt: z.number().int().nullable(),
        failingSince: z.number().int().nullable().openapi({
          description: "Since when every read of the mailbox has failed; null while reads succeed.",
        }),
        errorCode: z.string().nullable().openapi({ description: "The last failed read's code." }),
      })
      .openapi({ description: "How replies are read from the mailbox (CR-139)." }),
  })
  .openapi("MailboxHealth");

export const mailboxHealthListSchema = z
  .object({ items: z.array(mailboxHealthSchema) })
  .openapi("MailboxHealthList");

export const pausedSchema = z.object({ mailbox: mailboxHealthSchema }).openapi("PausedMailbox");

export const limitedSchema = z
  .object({ mailbox: mailboxHealthSchema })
  .openapi("MailboxWithBounceLimits");

export const resumedSchema = z.object({ mailbox: mailboxHealthSchema }).openapi("ResumedMailbox");
