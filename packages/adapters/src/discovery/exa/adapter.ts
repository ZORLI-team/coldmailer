/**
 * Suggests companies through Exa's search API: `POST /search` with the
 * workspace's key in `x-api-key`, the person's words as `query`, Exa's
 * `company` category and `numResults`. Each result's address becomes a
 * company domain; results without a usable domain, and a second result on
 * the same domain, are left out. Exa answers 401 or 403 for a key it
 * refuses, 402 when the key's credits ran out, 429 when busy. The key never
 * appears in an error.
 */
import {
  DISCOVERY_RESULTS_MAX,
  DISCOVERY_TIMEOUT_SECONDS,
  IMPORT_FIELD_MAX_CHARACTERS,
} from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { z } from "zod";
import { normalizeDomain } from "../domain.ts";
import { DISCOVERY_ERRORS } from "../errors.ts";
import type {
  DiscoveredCompany,
  DiscoveryAdapter,
  DiscoveryAdapterContext,
  DiscoveryQuery,
} from "../types.ts";
import { EXA_SEARCH_URL, type ExaConfig } from "./manifest.ts";

const MS_PER_SECOND = 1000;
const STATUS_TOO_MANY = 429;
const STATUS_SERVER_ERROR = 500;
const KEY_REFUSED: readonly number[] = [401, 402, 403];

const answerSchema = z.object({
  results: z.array(
    z.object({
      url: z.string(),
      title: z.string().nullish(),
    }),
  ),
});

function nameOf(title: string | null | undefined): string | null {
  const trimmed = (title ?? "").replace(/\s+/g, " ").trim();
  return trimmed === "" ? null : trimmed.slice(0, IMPORT_FIELD_MAX_CHARACTERS);
}

/** The answer's results as companies: one per domain, at most `limit`. */
export function companiesOf(
  results: z.infer<typeof answerSchema>["results"],
  limit: number,
): DiscoveredCompany[] {
  const found = new Map<string, DiscoveredCompany>();
  for (const result of results) {
    const domain = normalizeDomain(result.url);
    if (domain === null || found.has(domain)) continue;
    const url = result.url.startsWith("https://") ? result.url : `https://${domain}/`;
    found.set(domain, { name: nameOf(result.title), domain, url });
    if (found.size >= limit) break;
  }
  return [...found.values()];
}

export function createExaAdapter(context: DiscoveryAdapterContext<ExaConfig>): DiscoveryAdapter {
  const { apiKey, fetch: send } = context;
  return Object.freeze({
    async search(query: DiscoveryQuery) {
      const limit = Math.max(1, Math.min(query.limit, DISCOVERY_RESULTS_MAX));
      let response: Response;
      try {
        response = await send(EXA_SEARCH_URL, {
          method: "POST",
          headers: { "content-type": "application/json", "x-api-key": apiKey },
          body: JSON.stringify({
            query: query.text,
            type: "auto",
            category: "company",
            numResults: limit,
          }),
          redirect: "manual",
          signal: AbortSignal.timeout(DISCOVERY_TIMEOUT_SECONDS * MS_PER_SECOND),
        });
      } catch (error) {
        throw new AppError(DISCOVERY_ERRORS.unavailable, { cause: error });
      }
      const details = { provider: "exa", status: response.status };
      if (KEY_REFUSED.includes(response.status))
        throw new AppError(DISCOVERY_ERRORS.keyRefused, { details });
      if (response.status === STATUS_TOO_MANY || response.status >= STATUS_SERVER_ERROR)
        throw new AppError(DISCOVERY_ERRORS.unavailable, { details });
      if (!response.ok) throw new AppError(DISCOVERY_ERRORS.badAnswer, { details });
      const parsed = answerSchema.safeParse(await response.json().catch(() => null));
      if (!parsed.success) throw new AppError(DISCOVERY_ERRORS.badAnswer, { details });
      return companiesOf(parsed.data.results, limit);
    },
  } satisfies DiscoveryAdapter);
}
