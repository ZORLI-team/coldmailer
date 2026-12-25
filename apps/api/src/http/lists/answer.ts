/** What every list answers (CR-208): its items and the cursor of the next page. */
import { z } from "@hono/zod-openapi";

export const nextCursorSchema = z.string().nullable().openapi({
  description: "Send as `cursor` for the next page; null on the last page.",
});

/** The answer of a list that had `next` before; `next` keeps its old meaning. */
export const listAnswer = <Item extends z.ZodType, Next extends z.ZodType = z.ZodString>(
  name: string,
  item: Item,
  next: Next,
) =>
  z
    .object({
      items: z.array(item),
      next: next.nullable().openapi({
        description:
          "The older way to the next page. It is null on the last page, and also with another `sort` or, where pages were numbered, with `cursor`. Use `nextCursor`.",
        deprecated: true,
      }),
      nextCursor: nextCursorSchema,
    })
    .openapi(name);
