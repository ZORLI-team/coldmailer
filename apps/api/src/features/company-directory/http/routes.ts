/**
 * The company directory's routes (CR-195): whether the instance has a list
 * and which countries are in it, a country's kinds of business and regions,
 * and a search. All only read, and need `resources.read`; importing what was
 * found is `POST /v1/imports` with source `discovery`.
 */
import { COMPANY_SIZES } from "@ce/core/company-directory";
import { RESOURCES_READ } from "@ce/core/permissions";
import { jsonResponse, signInRefusals } from "../../../http/routes/platform/responses.ts";
import { createRoute } from "@hono/zod-openapi";
import { defineRoute, type ApiRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { importsOf } from "../../import/http/context.ts";
import { knownDomains } from "../known.ts";
import { countryIndex, directoryManifest, searchDirectory } from "../read.ts";
import { regionName } from "../regions.ts";
import { keywordsOf, kindsFor, labelOf, placeOf } from "../words.ts";
import {
  countryParamsSchema,
  directoryCountrySchema,
  directoryResultsSchema,
  directorySchema,
  kindsQuerySchema,
  searchQuerySchema,
} from "./schemas.ts";

const TAGS = ["company-directory"];
const missing = errorResponse(
  "The instance has no company list, or none for this country (`company_directory.*`).",
);

const getDirectoryRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "getCompanyDirectory",
    tags: TAGS,
    summary: "The built-in company list: whether there is one, and its countries",
    responses: {
      200: jsonResponse("The list.", directorySchema),
      ...signInRefusals(RESOURCES_READ),
    },
  }),
  handler: async (c) => {
    const manifest = await directoryManifest(c.env.BLOBS);
    if (manifest === null)
      return c.json(
        { ready: false, release: null, attribution: null, sizes: [], countries: [] },
        200,
      );
    const { release, attribution, sizes, countries } = manifest;
    return c.json(
      {
        ready: true,
        release,
        attribution,
        sizes: sizes ? [...COMPANY_SIZES] : [],
        countries: [...countries],
      },
      200,
    );
  },
});

const getCountryRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/{country}",
    operationId: "getCompanyDirectoryCountry",
    tags: TAGS,
    summary: "A country's kinds of business and regions in the company list",
    request: { params: countryParamsSchema, query: kindsQuerySchema },
    responses: {
      200: jsonResponse(
        "The kinds, by name or best match first, and the regions.",
        directoryCountrySchema,
      ),
      ...signInRefusals(RESOURCES_READ),
      404: missing,
    },
  }),
  handler: async (c) => {
    const { index } = await countryIndex(c.env.BLOBS, c.req.valid("param").country);
    const { q } = c.req.valid("query");
    const kinds = q === undefined ? Object.entries(index.kinds) : kindsFor(index.kinds, q);
    return c.json(
      {
        country: index.country,
        companies: index.companies,
        regions: index.regions.map((region) => ({
          ...region,
          name: regionName(index.country, region.code),
          towns: [...region.towns],
        })),
        kinds: kinds.map(([key, { path, rows }]) => ({
          key,
          label: labelOf(key),
          keywords: keywordsOf(key, path),
          companies: rows,
        })),
      },
      200,
    );
  },
});

const searchRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/{country}/companies",
    operationId: "searchCompanyDirectory",
    tags: TAGS,
    summary: "Find companies in the company list by kind, region, town, name and size",
    request: { params: countryParamsSchema, query: searchQuerySchema },
    responses: {
      200: jsonResponse("A page of companies; nothing is saved.", directoryResultsSchema),
      ...signInRefusals(RESOURCES_READ),
      404: missing,
      422: errorResponse("No such kind of business here, or a wrong cursor."),
    },
  }),
  handler: async (c) => {
    const { country } = c.req.valid("param");
    const { kind, region, town, name, size, cursor, limit } = c.req.valid("query");
    const { manifest, index } = await countryIndex(c.env.BLOBS, country);
    const page = await searchDirectory(c.env.BLOBS, manifest.release, index, {
      kinds: kind,
      region: region ?? null,
      town: town ?? null,
      name: name ?? null,
      sizes: size ?? [],
      cursor: cursor ?? null,
      limit,
    });
    const { member, db } = await importsOf(c);
    const known = await knownDomains(
      db.forWorkspace(member.workspaceId),
      page.items.map(({ domain }) => domain),
    );
    const items = page.items.map((row) => ({
      domain: row.domain,
      name: row.name,
      industry: labelOf(row.kind),
      location: placeOf(row, country),
      places: row.places,
      size: row.size,
      inWorkspace: known.has(row.domain),
    }));
    return c.json({ items, next: page.next, nextCursor: page.next }, 200);
  },
});

export const companyDirectoryRoutes: readonly ApiRoute[] = [
  getDirectoryRoute,
  getCountryRoute,
  searchRoute,
];
