/** Request and response shapes of `/u/{token}` (F-023). */
import { z } from "@hono/zod-openapi";

/** Any text: a token that is not ours answers the "link does not work" page, never a JSON error. */
export const unsubscribeParamsSchema = z.object({
  token: z.string().openapi({ param: { name: "token", in: "path" } }),
});

export const pageContent = { "text/html": { schema: z.string() } };
