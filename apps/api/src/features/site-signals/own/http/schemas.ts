/** Request and answer schemas of `/v1/site-signals` (CR-180). */
import {
  OWN_SIGNAL_NAME_MAX_CHARACTERS,
  OWN_SIGNAL_TERM_MAX_CHARACTERS,
  OWN_SIGNAL_TERM_MIN_CHARACTERS,
  OWN_SIGNAL_TERMS_MAX,
} from "@ce/core/constants";
import { isOwnSignalId } from "@ce/core/site-signals";
import { ULID_PATTERN } from "@ce/core/ids";
import { z } from "@hono/zod-openapi";

const PATTERN = `^sgn_${ULID_PATTERN}$`;

/** An own signal's id, wherever one is taken: here, in persona rules and in filters. */
export const ownSignalId = z
  .string()
  .regex(new RegExp(PATTERN))
  .refine(isOwnSignalId)
  .openapi({ description: "The id of a site signal the workspace defined, from the list." });

export const ownSignalParamsSchema = z.object({ signalId: ownSignalId });

const terms = (description: string) =>
  z
    .array(
      z.string().trim().min(OWN_SIGNAL_TERM_MIN_CHARACTERS).max(OWN_SIGNAL_TERM_MAX_CHARACTERS),
    )
    .max(OWN_SIGNAL_TERMS_MAX)
    .openapi({ description });
const words = terms(
  "Whole words or phrases of the page's visible text, in any case: `implant` does not match `implantation`.",
);
const addresses = terms(
  "Domains the page links to or loads from, subdomains included: `example.com`, without a path.",
);
const name = z.string().trim().min(1).max(OWN_SIGNAL_NAME_MAX_CHARACTERS).openapi({
  description: "What the signal says about a company: `Offers implants`.",
});
const inFirstEmails = z.boolean().openapi({
  description:
    "Whether a first email may cite the words found. Off unless a person turns it on: a word can be there for the wrong reason.",
});

export const ownSignalInputSchema = z
  .strictObject({
    name,
    words: words.default([]),
    addresses: addresses.default([]),
    inFirstEmails: inFirstEmails.default(false),
  })
  .openapi("OwnSiteSignalInput", {
    description:
      "At least one word or address, and at most OWN_SIGNAL_TERMS_MAX together. Any one of them found is a match.",
  });

export const ownSignalChangeSchema = z
  .strictObject({
    name: name.optional(),
    words: words.optional(),
    addresses: addresses.optional(),
    inFirstEmails: inFirstEmails.optional(),
  })
  .openapi("OwnSiteSignalChange");

export const ownSignalTermsSchema = z
  .strictObject({ words: words.default([]), addresses: addresses.default([]) })
  .openapi("OwnSiteSignalTerms");

export const ownSignalSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    words: z.array(z.string()),
    addresses: z.array(z.string()),
    inFirstEmails: z.boolean(),
    version: z.number().int().openapi({
      description:
        "One more for each change to its words or addresses; companies are then not checked for it until their next research or a check of stored pages.",
    }),
    changedBy: z.string(),
    changedAt: z.number().int(),
  })
  .openapi("OwnSiteSignal");

export const ownSignalPageSchema = z
  .object({ items: z.array(ownSignalSchema), next: z.null() })
  .openapi("OwnSiteSignalPage");

export const triedSchema = z
  .object({
    checked: z
      .number()
      .int()
      .openapi({ description: "How many of the newest researched companies were looked at." }),
    matches: z.array(
      z.object({
        companyId: z.string(),
        name: z.string(),
        quote: z.string().openapi({ description: "The words or tag that matched, as stored." }),
        sourceUrl: z.string(),
      }),
    ),
  })
  .openapi("OwnSiteSignalTry");

export const checkInputSchema = z
  .strictObject({
    before: z
      .string()
      .optional()
      .openapi({ description: "The `next` of the previous call, to go on from there." }),
  })
  .openapi("OwnSiteSignalCheckInput");

export const checkedSchema = z
  .object({
    checked: z.number().int(),
    found: z.number().int(),
    notKept: z.number().int().openapi({
      description:
        "Companies left not checked, as too few of their stored pages are still kept; their next research checks them.",
    }),
    next: z.string().nullable().openapi({
      description: "The `before` of the next call; null when every company was looked at.",
    }),
  })
  .openapi("OwnSiteSignalCheck");
