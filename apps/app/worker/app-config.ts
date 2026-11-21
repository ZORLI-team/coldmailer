/**
 * The app's own `/config.json` (AC-F015-2): the one value the static app
 * cannot find by itself, the API's base URL, worked out per request so one
 * build serves every deployment. Everything else, BuildBase's public details
 * included, the app then reads from the API's own `/config.json`.
 *
 * Decision D-024: no variable is needed. The API is the sibling Worker on the
 * same workers.dev subdomain or domain, named like the app with `app`
 * swapped for `api` (`coldmailer-app.<you>.workers.dev` finds
 * `coldmailer-api.<you>.workers.dev`; `app.example.com` finds
 * `api.example.com`). The App Worker's `API_BASE_URL` variable, when set,
 * overrides that guess (docs/configuration.md).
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

/** The label part that names the app, swapped for {@link API_PART} to find the API. */
const APP_PART = "app";
const API_PART = "api";

/**
 * The API's origin guessed from the app's own URL: the first label's last
 * `app` part (split on `-`) becomes `api`. Null when the app's address has no
 * such part, a port, or plain http.
 */
export function siblingApiOrigin(appUrl: string | undefined): string | null {
  if (appUrl === undefined || !URL.canParse(appUrl)) return null;
  const url = new URL(appUrl);
  if (url.protocol !== "https:" || url.port !== "") return null;
  const [first = "", ...rest] = url.hostname.split(".");
  const parts = first.split("-");
  const index = parts.lastIndexOf(APP_PART);
  if (index < 0 || rest.length === 0) return null;
  parts[index] = API_PART;
  return `https://${[parts.join("-"), ...rest].join(".")}`;
}

const HTTP_OK = 200;
const HTTP_UNAVAILABLE = 503;
const HEADERS = { "Content-Type": "application/json", "Cache-Control": "no-cache" };

/**
 * `{ apiBaseUrl }` from the `API_BASE_URL` override, else from the app's own
 * URL (`requestUrl`); or 503 in the API's error format naming the variable,
 * never its value, when the override is invalid or nothing can be found.
 */
export function appConfigAnswer(apiBaseUrl: string | undefined, requestUrl?: string): Response {
  const overridden = apiBaseUrl !== undefined && apiBaseUrl.trim() !== "";
  const origin = overridden ? apiOrigin(apiBaseUrl) : siblingApiOrigin(requestUrl);
  if (origin !== null)
    return new Response(JSON.stringify({ apiBaseUrl: origin }), {
      status: HTTP_OK,
      headers: HEADERS,
    });
  const error = {
    code: "config.not_configured",
    kind: "permanent",
    message: `The app could not find its API. Set ${API_BASE_URL_VARIABLE} on the app's Worker to the API's address.`,
    details: { missing: [API_BASE_URL_VARIABLE] },
    correlationId: crypto.randomUUID(),
  };
  return new Response(JSON.stringify({ error }), { status: HTTP_UNAVAILABLE, headers: HEADERS });
}
