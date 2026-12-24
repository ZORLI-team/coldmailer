/**
 * Companies (T-089, CR-112): the workspace's companies and people, and
 * importing them from CSV text or a domain list (previewed first, as in the
 * app). Importing sends no email:
 * research and fit scoring may then read the companies (model credits in
 * hosted mode), and every first email waits in the review queue for a
 * person.
 */
import { z } from "zod";
import { anySignalSchema } from "../../features/site-signals/index.ts";
import { importInputSchema } from "../../features/import/http/schemas.ts";
import { defineOutreachTool, workspaceField } from "./define.ts";
import { APP_PATHS, linked } from "./links.ts";

const COMPANY_ID = /^co_[0-9A-HJKMNP-TV-Z]{26}$/;

const before = z.string().optional().describe("The `next` of the previous page.");

export const listCompaniesTool = defineOutreachTool({
  name: "list_companies",
  title: "List companies",
  description:
    "Lists the workspace's companies, newest first, with how many people are known at each and the site signals their latest research saw (CR-141: concrete facts on their own pages, such as `google_ads` or `online_booking`), a page at a time. Find one by part of its name or domain with `search`. Filter with `signal` (seen) and `withoutSignal` (pages read, not seen), for example dentists running Google Ads with no online booking. Both also take the id of a signal the workspace defined (manage_site_signals, CR-180); a company's are its `ownSignals`.",
  access: "read",
  input: z.object({
    workspaceId: workspaceField,
    before,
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
  }),
  run: ({ before: page, search, signal, withoutSignal }, api) =>
    api.get("/v1/companies", { before: page, q: search, signal, withoutSignal }),
});

export const getCompanyTool = defineOutreachTool({
  name: "get_company",
  title: "Read a company",
  description:
    "Reads one company and the people known there, with its account (CR-124): what anyone in the workspace told it (prices, discounts, terms, promises, next steps, to whom and when), notes, who introduced or reports to whom (and colleagues someone named who are not contacts yet, CR-130), the conversations you may read, the attributes set on the company and its people (CR-127), each with what it means, and commitments suggested from sent mail that wait for a person (CR-131; keep or dismiss them with manage_account_memory). With `timeline`, also one page of who said what to whom there, newest first (CR-131): messages, commitments made, kept, dismissed or removed, notes with their versions and removal, introductions and relationships added or removed, and attributes set (with the value before, CR-133) or cleared, each with who and when; pass its `next` as `timelineCursor` for the page before. Stay consistent with it when you write to anyone there.",
  access: "read",
  input: z.object({
    workspaceId: workspaceField,
    companyId: z.string().regex(COMPANY_ID).describe("The company's id, from list_companies."),
    timeline: z.boolean().optional().describe("Also answer one page of the company's timeline."),
    timelineCursor: z
      .string()
      .optional()
      .describe("The timeline's `next` from the previous call, for the older page."),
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
  '`{ source: "csv", csv, fileName?, mapping? }` (a header row, then one company and at most one person per row; columns are guessed without a mapping) or `{ source: "domains", domains }` (one per line, or separated by commas or spaces).',
);

export const previewImportTool = defineOutreachTool({
  name: "preview_import",
  title: "Preview an import",
  description:
    "Says what an import of CSV text or a domain list would add and skip, with reasons and the column mapping guessed. Saves nothing.",
  access: "read",
  input: z.object({ workspaceId: workspaceField, import: importField }),
  run: ({ import: rows }, api) => api.send("POST", "/v1/imports/preview", rows),
});

export const importCompaniesTool = defineOutreachTool({
  name: "import_companies",
  title: "Import companies",
  description:
    "Imports companies and people from CSV text or a domain list (preview_import first). Sends no email: research and fit scoring may then read the companies (model credits in hosted mode), and every first email waits in the review queue for a person.",
  access: "write",
  input: z.object({ workspaceId: workspaceField, import: importField }),
  run: async ({ import: rows }, api) =>
    linked(await api.send("POST", "/v1/imports", rows), api.appUrl(APP_PATHS.companies)),
});
