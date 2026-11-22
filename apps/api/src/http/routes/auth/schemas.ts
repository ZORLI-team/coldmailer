/** Request and answer schemas of `/v1/auth` (F-011). */
import { z } from "@hono/zod-openapi";

export const verifyBodySchema = z
  .strictObject({
    code: z.string().trim().min(1).openapi({
      description: "The one-time code BuildBase's hosted sign-in page sent back to the app.",
    }),
  })
  .openapi("AuthVerify");

export const sessionSchema = z
  .strictObject({
    user: z.strictObject({
      id: z.string().openapi({ description: "The person's BuildBase user id." }),
      email: z.string(),
      name: z.string().optional(),
    }),
    sessionId: z.string().openapi({
      description:
        "BuildBase's session id, for the app's BuildBase provider, which calls BuildBase with it (docs/spikes/sdk-on-workers.md, gap 4). The API reads it from the HttpOnly cookie.",
    }),
    signedInAt: z.number().int().nullable().openapi({
      description:
        "When the person signed in here (ms since the epoch); null when no longer known. Sensitive actions need a recent sign-in.",
    }),
    instanceAdmin: z.boolean().openapi({ description: "Whether the person is an instance admin." }),
  })
  .openapi("Session");

export const sessionAnswerSchema = z
  .strictObject({ session: sessionSchema })
  .openapi("SessionAnswer");

export const signOutAnswerSchema = z
  .strictObject({ signedOut: z.literal(true) })
  .openapi("SignOutAnswer");
