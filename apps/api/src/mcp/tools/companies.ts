/**
 * Companies (T-089, CR-112): the workspace's companies and people, finding
 * more in the built-in list (CR-195), and importing them from CSV text, a
 * domain list or a search (previewed first, as in the app). Importing sends
 * no email; researching the companies later costs credits in hosted mode,
 * and every first email waits in the review queue for a person.
 */
import { COMPANY_SIZES } from "@ce/core/company-directory";
import {
  DIRECTORY_KINDS_MAX,
  DIRECTORY_KINDS_SHOWN_MAX,
  IMPORT_ROWS_MAX,
} from "@ce/core/constants";
import { idPattern } from "@ce/core/ids";
import { COMPANY_STAGES } from "@ce/core/places";
import { z } from "zod";
import { anySignalSchema } from "../../features/site-signals/index.ts";
import { COMPANY_FIELDS, importInputSchema } from "../../features/import/http/schemas.ts";
import { archivedField, defineOutreachTool, workspaceField } from "./define.ts";
import { APP_PATHS, linked } from "./links.ts";
import { cursorField, pageFields, pageQuery } from "./page.ts";

const COMPANY_ID = idPattern("co");
const ATTRIBUTE_ID = z.string().regex(idPattern("atr"));

export const listCompaniesTool = defineOutreachTool({
  name: "list_companies",
  title: "List companies",
  description:
    "Lists the workspace's companies, newest first, with how many people are known at each and the site signals their latest research saw (concrete facts on their own pages, such as `google_ads` or `online_booking`), a page at a time. Find one by part of its name or domain with `search`. Filter with `signal` (seen) and `withoutSignal` (pages read, not seen), for example dentists running Google Ads with no online booking. Both also take the id of a signal the workspace defined (manage_site_signals); a company's are its `ownSignals`. Filter by a detail saved on companies with `attribute` (an id from manage_attributes) and its value or range, or `withoutAttribute` for those where it is not set.",
  access: "read",
  input: z.object({
    workspaceId: workspaceField,
    ...pageFields(COMPANY_FIELDS),
    search: z
      .string()
      .optional()
      .describe("Only companies whose name or domain contains this, in any case."),
    signal: anySignalSchema
      .optional()
      .describe("Only companies whose latest research saw this site signal."),
    withoutSignal: anySignalSchema
      .optional()
      .describe(
        "Only companies whose latest research read their pages and did not see this signal.",
      ),
    stage: z
      .enum(COMPANY_STAGES)
      .optional()
      .describe("Only companies at this stage, such as `researching` or `not_a_fit`."),
    archived: archivedField,
    attribute: ATTRIBUTE_ID.optional().describe(
      "Only companies with a value for this attribute, by its id from manage_attributes.",
    ),
    attributeValue: z
      .string()
      .optional()
      .describe(
        "The value of `attribute`: text and links match when they contain it; a number, a choice, `yes` or `no` match exactly.",
      ),
    attributeAtLeast: z.number().optional().describe("For a number attribute: this or more."),
    attributeAtMost: z.number().optional().describe("For a number attribute: this or less."),
    withoutAttribute: ATTRIBUTE_ID.optional().describe(
      "Only companies with no value for this attribute.",
    ),
  }),
  run: (input, api) =>
    api.get("/v1/companies", {
      q: input.search,
      signal: input.signal,
      withoutSignal: input.withoutSignal,
      stage: input.stage,
      archived: input.archived,
      attribute: input.attribute,
      attributeValue: input.attributeValue,
      attributeAtLeast: input.attributeAtLeast,
      attributeAtMost: input.attributeAtMost,
      withoutAttribute: input.withoutAttribute,
      ...pageQuery(input),
    }),
});

export const getCompanyTool = defineOutreachTool({
  name: "get_company",
  title: "Read a company",
  description:
    "Reads one company and the people known there (`peopleNotSaved`: those research named and did not save, with why), with its account: what anyone in the workspace told it (prices, discounts, terms, promises, next steps, to whom and when), notes, who introduced or reports to whom (and colleagues someone named who are not contacts yet), the conversations you may read, the attributes set on the company and its people, each with what it means, and commitments suggested from sent mail that wait for a person (keep or dismiss them with manage_account_memory). With `timeline`, also one page of who said what to whom there, newest first: messages, commitments made, kept, dismissed or removed, notes with their versions and removal, introductions and relationships added or removed, and attributes set (with the value before) or cleared, each with who and when; pass its `nextCursor` as `timelineCursor` for the page before. Stay consistent with it when you write to anyone there.",
  access: "read",
  input: z.object({
    workspaceId: workspaceField,
    companyId: z.string().regex(COMPANY_ID).describe("The company's id, from list_companies."),
    timeline: z.boolean().optional().describe("Also answer one page of the company's timeline."),
    timelineCursor: z
      .string()
      .optional()
      .describe("The timeline's `nextCursor` from the previous call, for the older page."),
  }),
  run: async ({ companyId, timeline, timelineCursor }, api) => {
    const wantsTimeline = timeline === true || timelineCursor !== undefined;
    const [company, account, history] = await Promise.all([
      api.get(`/v1/companies/${companyId}`),
      api.get(`/v1/companies/${companyId}/account`),
      wantsTimeline
        ? api.get(`/v1/companies/${companyId}/timeline`, { cursor: timelineCursor })
        : Promise.resolve(undefined),
    ]);
    return linked(
      { ...company, account, ...(history === undefined ? {} : { timeline: history }) },
      api.appUrl(APP_PATHS.company(companyId)),
    );
  },
});

export const findCompaniesTool = defineOutreachTool({
  name: "find_companies",
  title: "Find companies",
  description:
    "Searches the built-in company list, open data on businesses with a website, by kind of business and place. Without `country` it answers the countries. With `country` and `about` (words such as `dentist` or `software`) it answers the kinds of business they fit and the regions, each with its biggest towns. With `kinds` it answers companies, a page at a time. Saves nothing: import the ones that fit the persona with import_companies (source `discovery`). When its answer names `sizes`, the list knows the size of some companies, and `sizes` in the call finds only those of the sizes the persona wants; a company's `size` is null when not known. A size or a kind can be wrong, so check a company's own site before you call it a fit. When `ready` is false this instance has no list: search the web instead, or ask for a CSV.",
  access: "read",
  input: z.object({
    workspaceId: workspaceField,
    country: z
      .string()
      .regex(/^[A-Z]{2}$/)
      .optional()
      .describe("The country's two-letter code, such as `US`."),
    about: z.string().optional().describe("Words for the kind of business, to find its `key`."),
    kinds: z
      .array(z.string())
      .min(1)
      .max(DIRECTORY_KINDS_MAX)
      .optional()
      .describe("Keys of kinds of business, from a call with `about`."),
    region: z.string().optional().describe("A region's code, from the country's `regions`."),
    town: z.string().optional().describe("Part of the town's name."),
    sizes: z
      .array(z.enum(COMPANY_SIZES))
      .min(1)
      .optional()
      .describe("How many people work there. Leaves out companies whose size is not known."),
    name: z.string().optional().describe("Part of the company's name or domain."),
    cursor: cursorField,
  }),
  run: async ({ country, about, kinds, region, town, sizes, name, cursor }, api) => {
    if (country === undefined) return await api.get("/v1/company-directory");
    const path = `/v1/company-directory/${country}`;
    if (kinds !== undefined) {
      const query = { kind: kinds, region, town, size: sizes, name, cursor };
      return await api.request("GET", `${path}/companies`, query);
    }
    const answer = await api.get(path, { q: about });
    const all = Array.isArray(answer["kinds"]) ? (answer["kinds"] as unknown[]) : [];
    return {
      ...answer,
      kinds: all.slice(0, DIRECTORY_KINDS_SHOWN_MAX),
      moreKinds: Math.max(0, all.length - DIRECTORY_KINDS_SHOWN_MAX),
    };
  },
});

export const listImportsTool = defineOutreachTool({
  name: "list_imports",
  title: "List imports",
  description:
    "Lists the workspace's latest imports, newest first, with what each added and skipped.",
  access: "read",
  input: z.object({ workspaceId: workspaceField }),
  run: (_input, api) => api.get("/v1/imports"),
});

const importField = importInputSchema.describe(
  '`{ source: "csv", csv, fileName?, mapping?, attributes? }` (a header row, then one company and at most one person per row; columns are guessed without a mapping, and a column whose header is the key or title of one of the workspace\'s attributes, such as follower_count, is saved as its value; `attributes` maps attribute ids to columns yourself), `{ source: "domains", domains }` (one per line, or separated by commas or spaces) or `{ source: "discovery", companies }` (companies found with find_companies or on the web, each `{ domain, name?, industry?, location? }`). A `domain` may be a person\'s own page on a shared site, such as `youtube.com/@name`, `instagram.com/name` or `medium.com/@name`: each is its own company.',
);

export const previewImportTool = defineOutreachTool({
  name: "preview_import",
  title: "Preview an import",
  description:
    "Says what an import of CSV text, a domain list or found companies would add and skip, with reasons and the column mapping guessed. Saves nothing.",
  access: "read",
  input: z.object({ workspaceId: workspaceField, import: importField }),
  run: ({ import: rows }, api) => api.send("POST", "/v1/imports/preview", rows),
});

export const importCompaniesTool = defineOutreachTool({
  name: "import_companies",
  title: "Import companies",
  description: `Imports companies and people from CSV text, a domain list or companies you found (preview_import first). More than ${String(IMPORT_ROWS_MAX)} rows go on in the background: when the answer's status is \`running\`, read get_import until it is \`done\`. Sends no email and costs no credits; researching the companies later does in hosted mode, and every first email waits in the review queue for a person.`,
  access: "write",
  input: z.object({ workspaceId: workspaceField, import: importField }),
  run: async ({ import: rows }, api) =>
    linked(await api.send("POST", "/v1/imports", rows), api.appUrl(APP_PATHS.companies)),
});
