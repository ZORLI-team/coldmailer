/**
 * The hosted sign-in code exchange, `POST /api/v1/auth/token` with
 * `{ code, orgId, clientId, clientSecret }` answering `{ data: { sessionId } }`.
 * SDK 1.2 has no helper for it (CR-116), so it stays a `fetch`.
 *
 * BuildBase checks the client, then its secret, then the code (live,
 * 2026-11-21): a stale saved client secret answers 400 "Invalid client
 * secret" whatever the code. That is the instance's to fix, never the
 * person's, so it is `buildbase.client_secret_refused`, not
 * `auth.sign_in_failed`, and the app shows it instead of sending the person
 * back to sign in (CR-117). The secret is never logged or returned.
 */
import { AppError } from "@ce/core/errors";
import { z } from "zod";
import type { Fetch } from "../../observability/index.ts";
import { BUILDBASE_ERRORS } from "./errors.ts";
import { parsed, unavailable, type BuildBaseServer } from "./http.ts";

const STATUS_BAD_REQUEST = 400;
const STATUS_FORBIDDEN = 403;
const sessionAnswer = z.object({ data: z.object({ sessionId: z.string().min(1) }) });
/** What BuildBase says when it refuses this app's client rather than the code. */
const CLIENT_REFUSED = /client (secret|id)/i;
const refusalAnswer = z.object({ message: z.string() });

export async function exchangeSignInCode(
  server: BuildBaseServer,
  code: string,
  clientSecret: string,
  fetchImpl: Fetch,
): Promise<string> {
  const { serverUrl, orgId, clientId } = server;
  let response: Response;
  try {
    response = await fetchImpl(`${serverUrl}/api/v1/auth/token`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code, orgId, clientId, clientSecret }),
    });
  } catch (error) {
    throw unavailable("code_exchange", undefined, error);
  }
  if (response.status >= STATUS_BAD_REQUEST && response.status <= STATUS_FORBIDDEN) {
    const refusal = refusalAnswer.safeParse(await response.json().catch(() => null));
    if (refusal.success && CLIENT_REFUSED.test(refusal.data.message))
      throw new AppError(BUILDBASE_ERRORS.clientSecretRefused, {
        details: { status: response.status },
      });
    throw new AppError(BUILDBASE_ERRORS.signInFailed, { details: { reason: "code" } });
  }
  if (!response.ok) throw unavailable("code_exchange", response.status);
  const answer: unknown = await response.json().catch(() => null);
  return parsed("code_exchange", answer, sessionAnswer).data.sessionId;
}
