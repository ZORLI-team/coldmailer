/**
 * A person as `/v1/companies` and `/v1/contacts` answer them (F-036, CR-163).
 * On its own, so that `contacts` can use it without loading the import's
 * readers, which load `contacts` in turn.
 */
import { z } from "@hono/zod-openapi";

export const contactSchema = z
  .object({
    id: z.string(),
    email: z.string().nullable(),
    name: z.string().nullable(),
    firstName: z.string().nullable(),
    title: z.string().nullable(),
    timeZone: z.string().nullable(),
    status: z.string(),
    foundOn: z.string().nullable().openapi({
      description: "The company's page research found them on, or null.",
    }),
    sharedAddress: z.string().nullable().openapi({
      description:
        "While they have no address: a shared inbox the company's pages show (such as info@), to use only if a person chooses it. Null otherwise.",
    }),
  })
  .openapi("Contact");
