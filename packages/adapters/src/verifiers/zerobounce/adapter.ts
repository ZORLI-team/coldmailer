/**
 * Verifies one address through ZeroBounce's validate API: `GET
 * /v2/validate` with the workspace's key and the address (ZeroBounce takes
 * the key only in the address of the request, so no error, log or detail
 * ever carries that address). Its `status` becomes the verdict: `valid`;
 * `catch-all` and `unknown` are risky; `invalid`, `spamtrap`, `abuse` and
 * `do_not_mail` are invalid. A key it refuses, or one out of credits, is
 * answered with 200 and an `error` text; 429 and 5xx mean try again later.
 */
import { CONTACT_PROVIDER_TIMEOUT_SECONDS } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { z } from "zod";
import { VERIFIER_ERRORS } from "../errors.ts";
import type {
  Verification,
  VerifierAdapter,
  VerifierAdapterContext,
  VerifierVerdict,
} from "../types.ts";
import { ZEROBOUNCE_VALIDATE_URL, type ZeroBounceConfig } from "./manifest.ts";

const MS_PER_SECOND = 1000;
const STATUS_TOO_MANY = 429;
const STATUS_SERVER_ERROR = 500;
const KEY_REFUSED: readonly number[] = [401, 403];

const VERDICTS: Readonly<Record<string, VerifierVerdict>> = {
  valid: "valid",
  "catch-all": "risky",
  unknown: "risky",
  invalid: "invalid",
  spamtrap: "invalid",
  abuse: "invalid",
  do_not_mail: "invalid",
};

const answerSchema = z.union([
  z.object({ error: z.string() }),
  z.object({ status: z.string(), sub_status: z.string().nullish() }),
]);

/** ZeroBounce's status as a verdict, or null for a status it does not document. */
export function verdictOf(status: string): VerifierVerdict | null {
  return VERDICTS[status.trim().toLowerCase()] ?? null;
}

export function createZeroBounceAdapter(
  context: VerifierAdapterContext<ZeroBounceConfig>,
): VerifierAdapter {
  const { apiKey, fetch: send } = context;
  return Object.freeze({
    async verify(address: string): Promise<Verification> {
      const url = new URL(ZEROBOUNCE_VALIDATE_URL);
      url.searchParams.set("api_key", apiKey);
      url.searchParams.set("email", address);
      url.searchParams.set("ip_address", "");
      let response: Response;
      try {
        response = await send(url.toString(), {
          headers: { accept: "application/json" },
          redirect: "manual",
          signal: AbortSignal.timeout(CONTACT_PROVIDER_TIMEOUT_SECONDS * MS_PER_SECOND),
        });
      } catch {
        // The request's address holds the key, so the network error is not kept as a cause.
        throw new AppError(VERIFIER_ERRORS.unavailable, { details: { provider: "zerobounce" } });
      }
      const details = { provider: "zerobounce", status: response.status };
      if (KEY_REFUSED.includes(response.status))
        throw new AppError(VERIFIER_ERRORS.keyRefused, { details });
      if (response.status === STATUS_TOO_MANY || response.status >= STATUS_SERVER_ERROR)
        throw new AppError(VERIFIER_ERRORS.unavailable, { details });
      if (!response.ok) throw new AppError(VERIFIER_ERRORS.badAnswer, { details });
      const parsed = answerSchema.safeParse(await response.json().catch(() => null));
      if (!parsed.success) throw new AppError(VERIFIER_ERRORS.badAnswer, { details });
      if ("error" in parsed.data) throw new AppError(VERIFIER_ERRORS.keyRefused, { details });
      const verdict = verdictOf(parsed.data.status);
      if (verdict === null) throw new AppError(VERIFIER_ERRORS.badAnswer, { details });
      const sub = parsed.data.sub_status ?? "";
      return { verdict, detail: sub === "" ? parsed.data.status : `${parsed.data.status}: ${sub}` };
    },
  } satisfies VerifierAdapter);
}
