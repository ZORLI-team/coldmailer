/**
 * One way to call the Cloudflare API v4 with an API token, shared by DNS
 * writes (domains) and Cloudflare for SaaS (tracking domains). Each caller
 * names its own errors: 401 and 403, or `success: false`, are `refused`; no
 * answer within DNS_LOOKUP_TIMEOUT_SECONDS, a 5xx or an unreadable answer is
 * `unavailable`. Every answer is parsed with zod.
 */
import { DNS_LOOKUP_TIMEOUT_SECONDS } from "@ce/core/constants";
import { AppError, type ErrorCode } from "@ce/core/errors";
import { MS_PER_SECOND } from "@ce/core/time";
import { z } from "zod";
import type { Fetcher } from "../../features/domains/dns/doh.ts";

export const CLOUDFLARE_API = "https://api.cloudflare.com/client/v4";

const HTTP_NOT_FOUND = 404;
const HTTP_SERVER_ERROR = 500;

const envelope = z.object({
  success: z.boolean(),
  errors: z.array(z.object({ code: z.number().optional() })).optional(),
  result: z.unknown(),
});

export interface CloudflareApiOptions {
  readonly fetch: Fetcher;
  readonly token: string;
  /** The API's address; CLOUDFLARE_API unless a test serves its own. */
  readonly apiUrl?: string;
  readonly errors: { readonly refused: ErrorCode; readonly unavailable: ErrorCode };
}

export interface CloudflareApi {
  /** The answer's `result`, or null for a 404 when `missingIsNull`. */
  call: (path: string, init?: RequestInit, missingIsNull?: boolean) => Promise<unknown>;
  /** `value` read with `schema`; an unexpected shape is `unavailable`. */
  resultOf: <Schema extends z.ZodType>(schema: Schema, value: unknown) => z.output<Schema>;
}

export function cloudflareApi(options: CloudflareApiOptions): CloudflareApi {
  const base = options.apiUrl ?? CLOUDFLARE_API;
  const { refused, unavailable } = options.errors;
  return {
    call: async (path, init = {}, missingIsNull = false) => {
      let response: Response;
      try {
        response = await options.fetch(`${base}${path}`, {
          ...init,
          headers: { authorization: `Bearer ${options.token}`, "content-type": "application/json" },
          signal: AbortSignal.timeout(DNS_LOOKUP_TIMEOUT_SECONDS * MS_PER_SECOND),
        });
      } catch (error) {
        throw new AppError(unavailable, { cause: error });
      }
      if (response.status >= HTTP_SERVER_ERROR)
        throw new AppError(unavailable, { details: { status: response.status } });
      if (missingIsNull && response.status === HTTP_NOT_FOUND) return null;
      const parsed = envelope.safeParse(await response.json().catch(() => null));
      if (!parsed.success) throw new AppError(unavailable);
      if (!response.ok || !parsed.data.success)
        throw new AppError(refused, {
          details: {
            status: response.status,
            codes: (parsed.data.errors ?? []).flatMap((error) => error.code ?? []),
          },
        });
      return parsed.data.result;
    },
    resultOf: (schema, value) => {
      const parsed = schema.safeParse(value);
      if (!parsed.success) throw new AppError(unavailable);
      return parsed.data;
    },
  };
}
