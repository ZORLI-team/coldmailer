/**
 * Finds one person's address through Hunter's Email Finder: `GET
 * /v2/email-finder` with the domain and the person's first and last name
 * (or full name when only one is known), the workspace's key in the
 * `X-API-KEY` header so it never sits in an address. Hunter answers the
 * address and a score from 0 to 100, or no address; an address that is not
 * at the domain asked is ignored. Hunter answers 401 for a key it refuses,
 * 429 when the key's plan has no searches left, 403 when it asks us to slow
 * down, and 451 for a person who asked not to be found (no address). The
 * key never appears in an error.
 */
import { CONTACT_PROVIDER_TIMEOUT_SECONDS } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { z } from "zod";
import { normalizeAddress } from "../address.ts";
import { FINDER_ERRORS } from "../errors.ts";
import type { FinderAdapter, FinderAdapterContext, FinderQuery, FoundAddress } from "../types.ts";
import { HUNTER_FINDER_URL, type HunterConfig } from "./manifest.ts";

const MS_PER_SECOND = 1000;
const STATUS_SERVER_ERROR = 500;
const KEY_REFUSED: readonly number[] = [401, 429];
const SLOW_DOWN: readonly number[] = [403];
/** Hunter knows no address for this person, or may not say it. */
const NOT_FOUND: readonly number[] = [400, 404, 422, 451];
const TOP_SCORE = 100;

const answerSchema = z.object({
  data: z.object({
    email: z.string().nullish(),
    score: z.number().nullish(),
  }),
});

/** Hunter's answer as an address at `domain`, or null. */
export function foundOf(
  data: z.infer<typeof answerSchema>["data"],
  domain: string,
): FoundAddress | null {
  const address = normalizeAddress(data.email ?? "");
  if (address === null || !address.endsWith(`@${domain}`)) return null;
  const score = data.score ?? null;
  return {
    address,
    confidence: score === null ? null : Math.max(0, Math.min(TOP_SCORE, Math.round(score))),
  };
}

export function createHunterAdapter(context: FinderAdapterContext<HunterConfig>): FinderAdapter {
  const { apiKey, fetch: send } = context;
  return Object.freeze({
    async find(query: FinderQuery) {
      const url = new URL(HUNTER_FINDER_URL);
      url.searchParams.set("domain", query.domain);
      if (query.lastName === null) url.searchParams.set("full_name", query.fullName);
      else {
        url.searchParams.set("first_name", query.firstName);
        url.searchParams.set("last_name", query.lastName);
      }
      let response: Response;
      try {
        response = await send(url.toString(), {
          headers: { accept: "application/json", "x-api-key": apiKey },
          redirect: "manual",
          signal: AbortSignal.timeout(CONTACT_PROVIDER_TIMEOUT_SECONDS * MS_PER_SECOND),
        });
      } catch (error) {
        throw new AppError(FINDER_ERRORS.unavailable, { cause: error });
      }
      const details = { provider: "hunter", status: response.status };
      if (KEY_REFUSED.includes(response.status))
        throw new AppError(FINDER_ERRORS.keyRefused, { details });
      if (SLOW_DOWN.includes(response.status) || response.status >= STATUS_SERVER_ERROR)
        throw new AppError(FINDER_ERRORS.unavailable, { details });
      if (NOT_FOUND.includes(response.status)) return null;
      if (!response.ok) throw new AppError(FINDER_ERRORS.badAnswer, { details });
      const parsed = answerSchema.safeParse(await response.json().catch(() => null));
      if (!parsed.success) throw new AppError(FINDER_ERRORS.badAnswer, { details });
      return foundOf(parsed.data.data, query.domain);
    },
  } satisfies FinderAdapter);
}
