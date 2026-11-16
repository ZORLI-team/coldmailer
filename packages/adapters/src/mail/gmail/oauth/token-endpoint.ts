/**
 * Google's token endpoint, shared by the code exchange and the refresh: a
 * form POST over https, its answer parsed with zod. Google's OAuth errors
 * map onto the outcomes the API acts on: `invalid_grant` (sign in again),
 * `invalid_client` and `unauthorized_client` (the provider app is Broken),
 * 429 and 5xx (transient), and a network failure (a timeout).
 */
import { AppError } from "@ce/core/errors";
import { z } from "zod";
import { MAIL_ERRORS } from "../../contract/errors.ts";
import type { TransientReason } from "./types.ts";

export const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";

const HTTP_TOO_MANY = 429;
const HTTP_SERVER_ERROR = 500;

const tokenSchema = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().int().positive(),
  refresh_token: z.string().min(1).optional(),
  scope: z.string().optional(),
});
export type GoogleTokens = z.infer<typeof tokenSchema>;

const errorSchema = z.object({ error: z.string() });

export type TokenAnswer =
  | { kind: "tokens"; tokens: GoogleTokens }
  | { kind: "invalid_grant" }
  | { kind: "invalid_client" }
  | { kind: "transient"; reason: TransientReason };

export async function postTokenForm(
  fetcher: typeof fetch,
  form: Record<string, string>,
): Promise<TokenAnswer> {
  let response: Response;
  try {
    response = await fetcher(GOOGLE_TOKEN_URL, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(form).toString(),
    });
  } catch {
    return { kind: "transient", reason: "timeout" };
  }
  if (response.status === HTTP_TOO_MANY) return { kind: "transient", reason: "rate_limited" };
  if (response.status >= HTTP_SERVER_ERROR) return { kind: "transient", reason: "server_error" };
  const json: unknown = await response.json().catch(() => null);
  if (response.ok) {
    const tokens = tokenSchema.safeParse(json);
    if (tokens.success) return { kind: "tokens", tokens: tokens.data };
    throw new AppError(MAIL_ERRORS.badResponse, { details: { source: "google token" } });
  }
  const error = errorSchema.safeParse(json);
  const code = error.success ? error.data.error : null;
  if (code === "invalid_grant") return { kind: "invalid_grant" };
  if (code === "invalid_client" || code === "unauthorized_client")
    return { kind: "invalid_client" };
  throw new AppError(MAIL_ERRORS.rejected, {
    details: { source: "google token", status: response.status, error: code },
  });
}
