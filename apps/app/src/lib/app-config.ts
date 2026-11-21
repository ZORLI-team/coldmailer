/**
 * Reads the app's own `/config.json` at start-up (AC-F015-2): the API's base
 * URL, served by the App Worker from its variables, so nothing about a
 * deployment is baked into the build. Parsed with zod; a missing or broken
 * answer becomes an ApiError the start-up screen can explain.
 */
import { ApiError, CLIENT_ERROR_CODES, errorFromAnswer } from "@ce/client";
import { z } from "zod";

export const APP_CONFIG_URL = "/config.json";
/** Names the app's own config read in errors, as the API's operation ids do. */
export const APP_CONFIG_OPERATION = "getAppConfig";

const appConfigSchema = z.object({ apiBaseUrl: z.url() });

export type AppConfig = z.infer<typeof appConfigSchema>;

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

async function readJson(response: Response): Promise<unknown> {
  try {
    return (await response.json()) as unknown;
  } catch {
    return undefined;
  }
}

export async function loadAppConfig(fetchImpl: Fetch = globalThis.fetch): Promise<AppConfig> {
  let response: Response;
  try {
    response = await fetchImpl(APP_CONFIG_URL, { cache: "no-store" });
  } catch (cause) {
    throw new ApiError({
      code: CLIENT_ERROR_CODES.networkFailed,
      kind: "retryable",
      message: "The app's configuration could not be loaded.",
      status: 0,
      operationId: APP_CONFIG_OPERATION,
      cause,
    });
  }
  const body = await readJson(response);
  if (!response.ok)
    throw errorFromAnswer({
      status: response.status,
      body,
      correlationId: null,
      operationId: APP_CONFIG_OPERATION,
    });
  const parsed = appConfigSchema.safeParse(body);
  if (parsed.success) return { apiBaseUrl: parsed.data.apiBaseUrl.replace(/\/+$/, "") };
  throw new ApiError({
    code: CLIENT_ERROR_CODES.unexpectedResponse,
    kind: "permanent",
    message: "The app's configuration is not in the expected format.",
    status: response.status,
    operationId: APP_CONFIG_OPERATION,
  });
}
