/** Test-only event types, registered once per test isolate. */
import { idSchema } from "@ce/core/ids";
import { defineEvent } from "@ce/core/events";
import { z } from "zod";

export const ORDER_PLACED = defineEvent(
  "test_order.placed",
  1,
  z.strictObject({ orderId: idSchema("evt") }),
  { topic: "mail" },
);

export const ORDER_REJECTED = defineEvent(
  "test_order.rejected",
  1,
  z.strictObject({ orderId: idSchema("evt"), reason: z.string() }),
  { topic: "send" },
);
