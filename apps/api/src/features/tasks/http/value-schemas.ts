/** An answer's value as it is sent and as it is shown (CR-185, CR-189). */
import { z } from "@hono/zod-openapi";

/** An answer's value, whatever its field's kind: text, number, true or false, a list, or rows. */
const cell = z.union([z.string(), z.number(), z.null()]);
const sentCell = z.union([z.string(), z.number(), z.boolean(), z.null()]);
/** What an agent may send: also yes or no in a row, and one row by itself (CR-189). */
export const sentValueSchema = z
  .union([
    z.string(),
    z.number(),
    z.boolean(),
    z.array(z.string()),
    z.array(z.record(z.string(), sentCell)),
    z.record(z.string(), sentCell),
  ])
  .openapi("SentTaskValue");
export const valueSchema = z
  .union([
    z.string(),
    z.number(),
    z.boolean(),
    z.array(z.string()),
    z.array(z.record(z.string(), cell)),
  ])
  .openapi("TaskValue");
