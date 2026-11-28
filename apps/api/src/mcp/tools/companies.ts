/**
 * Companies (T-089, CR-112): the workspace's companies and people, importing
 * them from CSV text or a domain list (previewed first, as in the app), and
 * asking a discovery provider for suggestions. Importing sends no email:
 * research and fit scoring may then read the companies (model credits in
 * hosted mode), and every first email waits in the review queue for a
 * person. Discovery spends the provider's credits on the workspace's own key,
 * which a person saves in the app's settings.
 */
import { z } from "zod";
import { DISCOVERY_PROVIDERS } from "../../features/import/index.ts";
import { importInputSchema, searchInputSchema } from "../../features/import/http/schemas.ts";
import { defineOutreachTool, workspaceField } from "./define.ts";
import { APP_PATHS, linked } from "./links.ts";

const COMPANY_ID = /^co_[0-9A-HJKMNP-TV-Z]{26}$/;

const before = z.string().optional().describe("The `next` of the previous page.");

export const listCompaniesTool = defineOutreachTool({
  name: "list_companies",
  title: "List companies",
  description:
    "Lists the workspace's companies, newest first, with how many people are known at each, a page at a time.",
  access: "read",
  input: z.object({ workspaceId: workspaceField, before }),
  run: ({ before: page }, api) => api.get("/v1/companies", { before: page }),
});

export const getCompanyTool = defineOutreachTool({
  name: "get_company",
  title: "Read a company",
  description:
    "Reads one company and the people known there, with its account (CR-124): what anyone in the workspace told it (prices, discounts, terms, promises, next steps, to whom and when), notes, who introduced or reports to whom (and colleagues someone named who are not contacts yet, CR-130), the conversations you may read, and the attributes set on the company and its people (CR-127), each with what it means. Stay consistent with it when you write to anyone there.",
  access: "read",
  input: z.object({
    workspaceId: workspaceField,
    companyId: z.string().regex(COMPANY_ID).describe("The company's id, from list_companies."),
  }),
  run: async ({ companyId }, api) => {
    const [company, account] = await Promise.all([
      api.get(`/v1/companies/${companyId}`),
      api.get(`/v1/companies/${companyId}/account`),
    ]);
    return linked({ ...company, account }, api.appUrl(APP_PATHS.company(companyId)));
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
  '`{ source: "csv", csv, fileName?, mapping? }` (a header row, then one company and at most one person per row; columns are guessed without a mapping) or `{ source: "domains" | "discovery", domains }` (one per line, or separated by commas or spaces).',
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

export const listDiscoveryProvidersTool = defineOutreachTool({
  name: "list_discovery_providers",
  title: "List discovery providers",
  description:
    "Lists the discovery providers and whether this workspace may search each (a person saves the provider's key in the app's settings).",
  access: "read",
  input: z.object({ workspaceId: workspaceField }),
  run: async (_input, api) =>
    linked(await api.get("/v1/discovery"), api.appUrl(APP_PATHS.discovery)),
});

export const searchDiscoveryTool = defineOutreachTool({
  name: "search_discovery",
  title: "Search a discovery provider",
  description:
    "Asks a discovery provider for companies matching a description. Costs the provider's credits on the workspace's own key. Saves nothing: import the domains you want with import_companies (source `discovery`). Sends no email.",
  access: "write",
  openWorld: true,
  input: z.object({
    workspaceId: workspaceField,
    provider: z.enum(DISCOVERY_PROVIDERS).describe("The provider, from list_discovery_providers."),
    ...searchInputSchema.shape,
  }),
  run: async ({ provider, query, limit }, api) =>
    linked(
      await api.send("POST", `/v1/discovery/${provider}/search`, { query, limit }),
      api.appUrl(APP_PATHS.importCompanies),
    ),
});
