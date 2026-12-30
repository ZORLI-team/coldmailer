/** Request and answer schemas of people added after their company's research (CR-175). */
import { MAX_CONTACTS_PER_COMPANY, NEW_PEOPLE_MAX } from "@ce/core/constants";
import { idPattern } from "@ce/core/ids";
import { z } from "@hono/zod-openapi";
import { NEW_PERSON_BLOCKS } from "../new-people/find.ts";

export const firstEmailsInputSchema = z
  .strictObject({
    contactIds: z
      .array(z.string().regex(idPattern("ct")))
      .min(1)
      .max(NEW_PEOPLE_MAX)
      .optional()
      .openapi({ description: "The people to write to; everyone listed when left out." }),
  })
  .openapi("FirstEmailsInput");

const fields = {
  personaId: z.string(),
  items: z.array(
    z.object({
      contactId: z.string(),
      name: z.string().nullable(),
      title: z.string().nullable(),
      email: z.string().nullable(),
      companyId: z.string(),
      companyName: z.string(),
      blocked: z
        .enum(NEW_PERSON_BLOCKS)
        .nullable()
        .openapi({
          description: `Why no first email can be written: \`company_full\` when ${String(MAX_CONTACTS_PER_COMPANY)} people there have one or are being emailed; \`skipped\` when an agent chose not to write to them; \`writing\` while their first email is being written; \`other_role\` when their job title is not one the persona looks for. Null when it can.`,
        }),
      why: z
        .string()
        .nullable()
        .openapi({ description: "The agent's reason, when `blocked` is `skipped`; else null." }),
    }),
  ),
  more: z.boolean().openapi({ description: "More people wait than are listed." }),
};

export const newPeopleSchema = z.object(fields).openapi("NewPeople");
export const firstEmailsSchema = z
  .object({
    ...fields,
    requested: z.array(z.string()).openapi({
      description: "The contacts whose first emails are being written.",
    }),
  })
  .openapi("FirstEmailsRequested");
