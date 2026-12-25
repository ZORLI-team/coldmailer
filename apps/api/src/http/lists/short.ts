/**
 * `?fields=` for the short lists that answer every item at once (CR-211):
 * `defineRoute({ chooses: itemsOf(mailboxListSchema), ... })`. There is no page
 * to read less of, so the route answers as it always does and the items are
 * cut to the chosen fields afterwards.
 */
import { z } from "@hono/zod-openapi";
import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../types.ts";
import { itemFields, type ItemFields } from "./fields.ts";

/** The fields of the items a list's answer holds; `always` names an item, `id` when left out. */
export const itemsOf = <Shape extends z.ZodRawShape>(
  answer: z.ZodObject<{ items: z.ZodArray<z.ZodObject<Shape>> }>,
  ...always: readonly Extract<keyof Shape, string>[]
): ItemFields => itemFields(answer.shape.items.element, always.length === 0 ? {} : { always });

const answerSchema = z.looseObject({ items: z.array(z.looseObject({})) });

/** Cuts the items of a list's answer to the fields asked for; refusals pass as they are. */
export function onlyChosenFields(item: ItemFields): MiddlewareHandler<AppEnv> {
  const asked = z.object(item.query);
  return async (c, next) => {
    await next();
    const { fields } = asked.safeParse(c.req.queries()).data ?? {};
    if (fields === undefined || !c.res.ok) return;
    const answer = answerSchema.parse(await c.res.json());
    c.res = new Response(
      JSON.stringify({ ...answer, items: item.of(fields).trim(answer.items) }),
      c.res,
    );
  };
}
