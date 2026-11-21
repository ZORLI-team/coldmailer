/**
 * HubSpot's API, as the adapter calls it: JSON over HTTPS to
 * `api.hubapi.com` with the private app token as a bearer token, a timeout
 * of CRM_TIMEOUT_SECONDS and no redirects. HubSpot answers 401 for a token
 * it refuses and 403 for a scope the app lacks (both `crm.key_refused`),
 * 429 when busy; 5xx and network failures are `crm.unavailable`; anything
 * else that is not a success, or an answer that does not parse, is
 * `crm.bad_answer`. A 409 (the record exists already) is answered to the
 * caller, which looks the record up again. The token never appears in an
 * error.
 */
import { CRM_TIMEOUT_SECONDS } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { z } from "zod";
import { CRM_ERRORS } from "./errors.ts";
import { HUBSPOT_API_URL } from "./manifest.ts";

const MS_PER_SECOND = 1000;
const STATUS_TOO_MANY = 429;
const STATUS_SERVER_ERROR = 500;
export const STATUS_CONFLICT = 409;
const KEY_REFUSED: readonly number[] = [401, 403];

/** A CRM record as HubSpot answers it: its id and the properties asked for. */
export const recordSchema = z.object({
  id: z.string().min(1),
  properties: z.record(z.string(), z.string().nullable()).default({}),
});
export type HubSpotRecord = z.infer<typeof recordSchema>;

export const searchAnswerSchema = z.object({
  results: z.array(recordSchema),
  paging: z.object({ next: z.object({ after: z.string() }).optional() }).optional(),
});

export const associationsSchema = z.object({
  results: z.array(z.object({ toObjectId: z.union([z.string(), z.number()]) })),
});

export interface HubSpotCall {
  readonly method: "GET" | "POST" | "PUT";
  /** The path under the API, such as `/crm/v3/objects/companies`. */
  readonly path: string;
  readonly body?: unknown;
}

export interface HubSpotClient {
  /** Calls HubSpot; answers the parsed body, or `conflict` for a 409. */
  call<Schema extends z.ZodType>(
    request: HubSpotCall,
    schema: Schema,
  ): Promise<z.infer<Schema> | "conflict">;
}

export function hubspotClient(apiKey: string, send: typeof fetch): HubSpotClient {
  return Object.freeze({
    async call<Schema extends z.ZodType>(request: HubSpotCall, schema: Schema) {
      let response: Response;
      try {
        response = await send(`${HUBSPOT_API_URL}${request.path}`, {
          method: request.method,
          headers: {
            authorization: `Bearer ${apiKey}`,
            accept: "application/json",
            ...(request.body === undefined ? {} : { "content-type": "application/json" }),
          },
          ...(request.body === undefined ? {} : { body: JSON.stringify(request.body) }),
          redirect: "manual",
          signal: AbortSignal.timeout(CRM_TIMEOUT_SECONDS * MS_PER_SECOND),
        });
      } catch (error) {
        throw new AppError(CRM_ERRORS.unavailable, {
          cause: error,
          details: { provider: "hubspot" },
        });
      }
      const details = { provider: "hubspot", status: response.status };
      if (KEY_REFUSED.includes(response.status))
        throw new AppError(CRM_ERRORS.keyRefused, { details });
      if (response.status === STATUS_TOO_MANY || response.status >= STATUS_SERVER_ERROR)
        throw new AppError(CRM_ERRORS.unavailable, { details });
      if (response.status === STATUS_CONFLICT) return "conflict";
      if (!response.ok) throw new AppError(CRM_ERRORS.badAnswer, { details });
      const parsed = schema.safeParse(await response.json().catch(() => null));
      if (!parsed.success) throw new AppError(CRM_ERRORS.badAnswer, { details });
      return parsed.data;
    },
  } satisfies HubSpotClient);
}

/** The answer, refusing a conflict where none is expected. */
export function settled<Value>(answer: Value | "conflict", status = STATUS_CONFLICT): Value {
  if (answer === "conflict")
    throw new AppError(CRM_ERRORS.badAnswer, { details: { provider: "hubspot", status } });
  return answer;
}
