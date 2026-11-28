/** Request and answer schemas of `/v1/attributes` (CR-127). */
import {
  ATTRIBUTE_CHOICES_MAX,
  ATTRIBUTE_DESCRIPTION_MAX_CHARACTERS,
  ATTRIBUTE_KEY_MAX_CHARACTERS,
  ATTRIBUTE_TITLE_MAX_CHARACTERS,
  ATTRIBUTE_VALUE_MAX_CHARACTERS,
} from "@ce/core/constants";
import { z } from "@hono/zod-openapi";
import { archivedQuery } from "../../archiving/query.ts";
import { ATTRIBUTE_KEY_PATTERN } from "../validate.ts";

const ULID = "[0-9A-HJKMNP-TV-Z]{26}";

export const ATTRIBUTE_TARGETS = ["company", "contact", "member"] as const;
export const ATTRIBUTE_VALUE_TYPES = ["text", "number", "yes_no", "choice"] as const;

const attributeId = z
  .string()
  .regex(new RegExp(`^atr_${ULID}$`))
  .openapi({ description: "The attribute's id, from the list." });
const target = z.enum(ATTRIBUTE_TARGETS).openapi({
  description:
    "What the attribute describes: a `company`, a `contact` (a person at a company) or a `member` (a person in this workspace, who sends).",
});
const entityId = z.string().min(1).openapi({
  description:
    "The company (`co_…`), the contact (`ct_…`), or the member's user id; `me` for your own member attributes.",
});

export const definitionParamsSchema = z.object({ attributeId });
export const valuesParamsSchema = z.object({ target, entityId });
export const valueParamsSchema = z.object({ target, entityId, attributeId });

export const listQuerySchema = z.object({
  appliesTo: z.enum(ATTRIBUTE_TARGETS).optional().openapi({
    description: "Only the attributes of one kind of record.",
  }),
  ...archivedQuery,
});

const key = z
  .string()
  .trim()
  .min(1)
  .max(ATTRIBUTE_KEY_MAX_CHARACTERS)
  .regex(ATTRIBUTE_KEY_PATTERN, "Lower snake_case: words of a-z and 0-9 joined by _")
  .openapi({
    description:
      "Lower snake_case that says what it holds, unique for its kind of record: `preferred_meeting_length_minutes`, `price_quote_currency`.",
  });
const title = z.string().trim().min(1).max(ATTRIBUTE_TITLE_MAX_CHARACTERS).openapi({
  description: "A short name people see: `Meeting length`.",
});
const description = z.string().trim().min(1).max(ATTRIBUTE_DESCRIPTION_MAX_CHARACTERS).openapi({
  description:
    "What it means and how reply drafts and first emails should use it: `Quote prices in this currency. Only mention it if they ask about price.`",
});
const choices = z
  .array(z.string().trim().min(1).max(ATTRIBUTE_VALUE_MAX_CHARACTERS))
  .max(ATTRIBUTE_CHOICES_MAX)
  .nullable()
  .optional()
  .openapi({ description: "The choices of a `choice` attribute; other types take none." });

export const definitionInputSchema = z
  .strictObject({
    key,
    title,
    description,
    appliesTo: target,
    valueType: z.enum(ATTRIBUTE_VALUE_TYPES).openapi({
      description: "`text`, `number`, `yes_no` (true or false) or `choice` (one of `choices`).",
    }),
    choices,
  })
  .openapi("AttributeInput");

export const definitionChangeSchema = z
  .strictObject({
    key: key.optional(),
    title: title.optional(),
    description: description.optional(),
    choices,
  })
  .openapi("AttributeChange", {
    description: "What it applies to and its type are fixed once it is made.",
  });

export const definitionSchema = z
  .object({
    id: z.string(),
    key: z.string(),
    title: z.string(),
    description: z.string(),
    appliesTo: z.enum(ATTRIBUTE_TARGETS),
    valueType: z.enum(ATTRIBUTE_VALUE_TYPES),
    choices: z.array(z.string()).nullable(),
    archivedAt: z.number().int().nullable(),
    changedBy: z.string(),
    changedAt: z.number().int(),
  })
  .openapi("Attribute");

export const definitionPageSchema = z
  .object({ items: z.array(definitionSchema), next: z.null() })
  .openapi("AttributePage");

const value = z.union([z.string(), z.number(), z.boolean()]).openapi({
  description: "Text or a choice as a string, a number, or true for yes and false for no.",
});

export const valueInputSchema = z.strictObject({ value }).openapi("AttributeValueInput");

export const valueSchema = z
  .object({
    attributeId: z.string(),
    key: z.string(),
    title: z.string(),
    description: z.string(),
    valueType: z.enum(ATTRIBUTE_VALUE_TYPES),
    choices: z.array(z.string()).nullable(),
    value: value.nullable().openapi({ description: "The value set, or null when none is." }),
    setBy: z.string().nullable(),
    setAt: z.number().int().nullable(),
  })
  .openapi("AttributeValue");

export const valuesSchema = z
  .object({
    target: z.enum(ATTRIBUTE_TARGETS),
    entityId: z.string(),
    items: z.array(valueSchema).openapi({
      description: "Every attribute in use for this kind of record, oldest first, set or not.",
    }),
  })
  .openapi("AttributeValues");

export const accountAttributesSchema = z
  .object({
    company: z.array(valueSchema).openapi({ description: "The company's values that are set." }),
    contacts: z.array(z.object({ contactId: z.string(), values: z.array(valueSchema) })).openapi({
      description: "Each person's values that are set; people with none are left out.",
    }),
  })
  .openapi("AccountAttributes");
