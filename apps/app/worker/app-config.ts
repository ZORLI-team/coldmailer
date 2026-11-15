/**
 * The app's own `/config.json` (AC-F015-2): the one value the static app
 * cannot find by itself, the API's base URL, read per request from the App
 * Worker's `API_BASE_URL` variable (set in the Cloudflare dashboard), so one
 * build serves every deployment. Everything else, BuildBase's public details
 * included, the app then reads from the API's own `/config.json`.
 *
 * Shared by the App Worker (`worker/index.ts`) and the Vite dev server.
 */
export const APP_CONFIG_PATH = "/config.json";

/** The variable naming the API, in the error the app shows when it is missing. */
export const API_BASE_URL_VARIABLE = "API_BASE_URL";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** An http(s) origin; plain http only for a local host. Null when it is not one. */
export function apiOrigin(value: string | undefined): string | null {
  const trimmed = value?.trim().replace(/\/+$/, "") ?? "";
  if (!URL.canParse(trimmed)) return null;
  const url = new URL(trimmed);
  if (url.origin !== trimmed) return null;
  const local = LOCAL_HOSTS.has(url.hostname);
  return url.protocol === "https:" || (url.protocol === "http:" && local) ? trimmed : null;
}

const HTTP_OK = 200;
const HTTP_UNAVAILABLE = 503;
const HEADERS = { "Content-Type": "application/json", "Cache-Control": "no-cache" };

/** `{ apiBaseUrl }`, or 503 in the API's error format naming the variable, never its value. */
export function appConfigAnswer(apiBaseUrl: string | undefined): Response {
  const origin = apiOrigin(apiBaseUrl);
  if (origin !== null)
    return new Response(JSON.stringify({ apiBaseUrl: origin }), {
      status: HTTP_OK,
      headers: HEADERS,
    });
  const error = {
    code: "config.not_configured",
    kind: "permanent",
    message: `Set ${API_BASE_URL_VARIABLE} on the app's Worker to the API's address.`,
    details: { missing: [API_BASE_URL_VARIABLE] },
    correlationId: crypto.randomUUID(),
  };
  return new Response(JSON.stringify({ error }), { status: HTTP_UNAVAILABLE, headers: HEADERS });
}
