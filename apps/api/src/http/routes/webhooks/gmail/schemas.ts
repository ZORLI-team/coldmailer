/** The Gmail push endpoint's path and answer (F-019). */
import { ID_BODY_PATTERN, idPattern } from "@ce/core/ids";
import { z } from "@hono/zod-openapi";

export const gmailPushParamsSchema = z.object({
  /** Whose provider app's subscription pushes here: `instance`, or the workspace's id. */
  account: z
    .string()
    .regex(new RegExp(`^(instance|ws_${ID_BODY_PATTERN})$`))
    .openapi({ param: { name: "account", in: "path" }, example: "instance" }),
  providerAppId: z
    .string()
    .regex(idPattern("app"))
    .openapi({
      param: { name: "providerAppId", in: "path" },
      example: "app_01JD0000000000000000000001",
    }),
});

export const gmailPushReceiptSchema = z
  .strictObject({
    received: z.literal(true),
    /**
     * `woken`: the mailbox's sync was told to read its changes; `ignored`:
     * no connected, usable mailbox of this app has that address; `replayed`:
     * this push was received before.
     */
    outcome: z.enum(["woken", "ignored", "replayed"]),
  })
  .openapi("GmailPushReceipt");
export type GmailPushOutcome = z.infer<typeof gmailPushReceiptSchema>["outcome"];
