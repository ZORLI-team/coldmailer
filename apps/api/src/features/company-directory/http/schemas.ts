/** Request and answer schemas of `/v1/company-directory` (CR-195). */
import { COMPANY_SIZES } from "@ce/core/company-directory";
import {
  DIRECTORY_KINDS_MAX,
  IMPORT_FIELD_MAX_CHARACTERS,
  SEARCH_QUERY_MAX_CHARACTERS,
} from "@ce/core/constants";
import { z } from "@hono/zod-openapi";
import { nextCursorSchema, pagingQuery } from "../../../http/lists/index.ts";
import { DIRECTORY_PAGE_SIZE } from "@ce/core/constants";

const words = z.string().trim().min(1).max(SEARCH_QUERY_MAX_CHARACTERS).optional();
const kind = z
  .string()
  .regex(/^[a-z0-9_]+$/)
  .max(IMPORT_FIELD_MAX_CHARACTERS);

const size = z.enum(COMPANY_SIZES);

export const countryParamsSchema = z.object({
  country: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .openapi({ description: "The country's two-letter code.", example: "US" }),
});
export const kindsQuerySchema = z.object({
  q: words.openapi({
    description: "Only kinds of business these words fit, best first, such as `dentist`.",
  }),
});
export const searchQuerySchema = z.object({
  kind: z
    .union([kind.transform((one) => [one]), z.array(kind).min(1).max(DIRECTORY_KINDS_MAX)])
    .openapi({
      type: "array",
      items: { type: "string" },
      maxItems: DIRECTORY_KINDS_MAX,
      description: "Kinds of business, by key; repeat it for several.",
      example: ["dental_clinic"],
    }),
  region: words.openapi({
    description: "A region's code, as the country lists it.",
    example: "NY",
  }),
  town: words.openapi({ description: "Part of the town's name." }),
  name: words.openapi({ description: "Part of the company's name or domain." }),
  size: z
    .union([size.transform((one) => [one]), z.array(size).min(1).max(COMPANY_SIZES.length)])
    .optional()
    .openapi({
      type: "array",
      items: { type: "string", enum: [...COMPANY_SIZES] },
      maxItems: COMPANY_SIZES.length,
      description:
        "How many people work there; repeat it for several. Companies whose size is not known are left out.",
      example: ["11-50"],
    }),
  ...pagingQuery({ pageSize: DIRECTORY_PAGE_SIZE }),
});

export const directorySchema = z
  .object({
    ready: z.boolean().openapi({
      description: "False while the instance's operator has loaded no company list.",
    }),
    release: z.string().nullable(),
    attribution: z.string().nullable().openapi({ description: "Who the data is from." }),
    sizes: z.array(size).openapi({
      description: "The sizes `size` can ask for; none when the list knows no company sizes.",
    }),
    countries: z.array(z.object({ code: z.string(), companies: z.number().int() })),
  })
  .openapi("CompanyDirectory");

export const directoryCountrySchema = z
  .object({
    country: z.string(),
    companies: z.number().int(),
    regions: z.array(
      z.object({
        code: z.string(),
        name: z.string().nullable().openapi({ description: "Its name, in the countries we know." }),
        companies: z.number().int(),
        towns: z.array(z.string()).openapi({
          description: "Its biggest towns, which say which region the code is.",
        }),
      }),
    ),
    kinds: z.array(
      z.object({
        key: z.string(),
        label: z.string(),
        keywords: z.array(z.string()).openapi({ description: "Other words that find it." }),
        companies: z.number().int(),
      }),
    ),
  })
  .openapi("CompanyDirectoryCountry");

export const directoryResultsSchema = z
  .object({
    items: z.array(
      z.object({
        domain: z.string(),
        name: z.string(),
        industry: z.string().openapi({ description: "Its kind of business, in words." }),
        location: z.string(),
        places: z.number().int().openapi({ description: "How many places name this website." }),
        size: size.nullable().openapi({
          description: "How many people work there; null when not known.",
        }),
        inWorkspace: z.boolean().openapi({ description: "The workspace has it already." }),
      }),
    ),
    next: z.string().nullable().openapi({
      description: "The same as `nextCursor`, which replaces it.",
      deprecated: true,
    }),
    nextCursor: nextCursorSchema.openapi({
      description:
        "Send it back as `cursor` to go on; null at the end. A page may hold few or none and still have a next, when the search is a long one.",
    }),
  })
  .openapi("CompanyDirectoryResults");
