/** Request and answer schemas of the placement tests' routes (CR-252). */
import { PLACEMENT_MAILBOXES_MAX } from "@ce/core/constants";
import { idPattern } from "@ce/core/ids";
import { z } from "@hono/zod-openapi";
import { testContentRules, testContentShape } from "./schemas.ts";

export const startPlacementTestSchema = testContentRules(
  z.strictObject({
    ...testContentShape,
    to: z
      .array(z.string().regex(idPattern("mbx")))
      .min(1)
      .max(PLACEMENT_MAILBOXES_MAX)
      .optional()
      .openapi({
        description:
          "The connected mailboxes to write to; left out, the others you may use, those on other domains first.",
      }),
  }),
).openapi("StartPlacementTest");

const copySchema = z
  .object({
    mailboxId: z.string(),
    address: z.string(),
    sameDomain: z.boolean().openapi({
      description:
        "On the sending mailbox's own domain, which often lets its own email through: weak evidence.",
    }),
    result: z.enum(["waiting", "inbox", "tab", "spam", "elsewhere", "missing", "unread"]).openapi({
      description:
        "`tab`: Gmail's inbox, in a tab such as Promotions. `elsewhere`: archived, filtered or deleted. `missing`: not found in time. `unread`: that mailbox could not be read.",
    }),
    resultAt: z.number().int().nullable(),
  })
  .openapi("PlacementCopy");

export const placementTestSchema = z
  .object({
    id: z.string(),
    mailboxId: z.string().openapi({ description: "The mailbox that sent it." }),
    subject: z.string(),
    sentAt: z.number().int(),
    finished: z.boolean().openapi({ description: "No copy is waited for any more." }),
    copies: z.array(copySchema),
  })
  .openapi("PlacementTest");

export const placementTestListSchema = z
  .object({ items: z.array(placementTestSchema) })
  .openapi("PlacementTestList");
