/** What a person sends to decide on a first email under `/v1/review`, or to change it (F-041). */
import { ANGLE_SLOT_MAX_CHARACTERS, ANGLE_SLOTS_MAX } from "@ce/core/constants";
import { z } from "@hono/zod-openapi";
import { isTimeZone } from "../../sequences/window.ts";
import { REJECT_REASONS } from "../events.ts";
import { id } from "./schemas.ts";

export const approveSchema = z
  .strictObject({
    runId: id("cor").openapi({ description: "The research run of the angle shown." }),
    campaignId: id("cmp").optional().openapi({
      description:
        "The campaign to enrol in (its sequence, from its mailbox pool); left out with no sequence named, the campaign that targets the angle's persona.",
    }),
    sequenceId: id("seq").optional().openapi({
      description: "A sequence to enrol in outside any campaign, with `mailboxId`.",
    }),
    mailboxId: id("mbx").optional(),
    timeZone: z
      .string()
      .refine(isTimeZone, "an IANA time zone, such as Europe/London")
      .optional()
      .openapi({ description: "The contact's time zone, when it is not stored." }),
    keepTimeZone: z.boolean().optional().openapi({
      description:
        "The person says `timeZone` is the contact's: it is saved on them when none is stored.",
    }),
    slots: z
      .record(z.string(), z.string().max(ANGLE_SLOT_MAX_CHARACTERS))
      .refine((slots) => Object.keys(slots).length <= ANGLE_SLOTS_MAX, "too many slots")
      .optional()
      .openapi({ description: "Edited slot texts, by slot name; an edit is recorded." }),
    editedAt: z.number().int().nullable().optional().openapi({
      description:
        "The `edit.at` of the email as you read it; left out when it had no edit. An email edited since is refused (`review.email_changed`).",
    }),
    writtenAt: z.number().int().optional().openapi({
      description:
        "The `writtenAt` of the email as you read it. One an agent wrote again since is refused (`review.email_changed`).",
    }),
  })
  .refine((input) => (input.sequenceId === undefined) === (input.mailboxId === undefined), {
    error: "name a sequence and a mailbox together, or neither (the campaign's)",
    path: ["mailboxId"],
  })
  .refine((input) => input.campaignId === undefined || input.sequenceId === undefined, {
    error: "name a campaign or a sequence, not both",
    path: ["sequenceId"],
  })
  .openapi("ApproveAngleInput");

export const editEmailSchema = z
  .strictObject({
    runId: id("cor").openapi({ description: "The `runId` of the review item you read." }),
    slots: z
      .record(z.string(), z.string().max(ANGLE_SLOT_MAX_CHARACTERS))
      .refine((slots) => Object.keys(slots).length > 0, "name a slot to change")
      .refine((slots) => Object.keys(slots).length <= ANGLE_SLOTS_MAX, "too many slots")
      .openapi({
        description:
          "New texts by slot name (the item's `aiSlots`); a slot left out keeps its text.",
        example: { subject: "Your reminder emails", ask: "Worth a short call next week?" },
      }),
    editedAt: z.number().int().nullable().optional().openapi({
      description:
        "The `edit.at` of the email you read, or null when it showed no edit. The change is refused when it was edited since.",
    }),
    writtenAt: z.number().int().optional().openapi({
      description:
        "The `writtenAt` of the email you read; refused when it was written again since.",
    }),
  })
  .openapi("EditFirstEmailInput");

export const rejectSchema = z
  .strictObject({ runId: id("cor"), reason: z.enum(REJECT_REASONS) })
  .openapi("RejectAngleInput");

export const undoSchema = z
  .strictObject({ runId: id("cor").openapi({ description: "The run of the rejected angle." }) })
  .openapi("UndoRejectionInput");
