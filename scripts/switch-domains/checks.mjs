// @ts-check
/**
 * The checks scripts/switch-domains.mjs runs on the new hosts (T-075), and
 * the console steps it prints for the person (docs/DOMAINS.md).
 */
import { z } from "zod";

const configSchema = z.object({ apiBaseUrl: z.string() });

/**
 * The checks on the new hosts. Each answers ok and what was seen.
 * @param {import("../setup-cloudflare/cloudflare.mjs").Fetch} fetch
 * @param {string} appOrigin @param {string} apiOrigin
 * @returns {Promise<{ name: string, ok: boolean, detail: string }[]>}
 */
export async function checkHosts(fetch, appOrigin, apiOrigin) {
  /** @param {string} name @param {() => Promise<string | null>} run problem, or null when fine */
  const check = async (name, run) => {
    try {
      const problem = await run();
      return { name, ok: problem === null, detail: problem ?? "ok" };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        name,
        ok: false,
        detail: `no answer (${message}); a new certificate can take a few minutes: run again with --check`,
      };
    }
  };
  /** @param {string} url */
  const configNames = async (url) => {
    const response = await fetch(url);
    if (!response.ok) return `answered ${response.status}`;
    const found = configSchema.safeParse(await response.json().catch(() => null));
    if (!found.success) return "answered something that is not its config";
    return found.data.apiBaseUrl === apiOrigin
      ? null
      : `names the API ${found.data.apiBaseUrl}, not ${apiOrigin}`;
  };
  return [
    await check(`${apiOrigin}/health`, async () => {
      const response = await fetch(`${apiOrigin}/health`);
      return response.ok ? null : `answered ${response.status}`;
    }),
    await check(`${apiOrigin}/config.json names the new API`, () =>
      configNames(`${apiOrigin}/config.json`),
    ),
    await check(`${appOrigin}/config.json names the new API`, () =>
      configNames(`${appOrigin}/config.json`),
    ),
    await check(`the API lets ${appOrigin} call it with credentials`, async () => {
      const response = await fetch(`${apiOrigin}/config.json`, {
        method: "OPTIONS",
        headers: { origin: appOrigin, "access-control-request-method": "GET" },
      });
      return response.headers.get("access-control-allow-origin") === appOrigin
        ? null
        : "refused: the app origins saved on the setup page leave it out; set the API Worker's APP_ORIGINS variable to the new and the old app address (or, on the old app, Settings > Setup > App address, empty the list), then check again";
    }),
  ];
}

/** What the person changes in the consoles (docs/DOMAINS.md). @param {string} appOrigin @param {string} apiOrigin */
export function consoleSteps(appOrigin, apiOrigin) {
  return [
    `Cloudflare: set the API Worker's variable APP_ORIGINS to ${appOrigin} and the old app address, comma-separated, so both work while you move and agents' links open the new app. Do not set API_BASE_URL yet: agents connected on the old address would have to connect again.`,
    `BuildBase: add the sign-in return address ${appOrigin}/sign-in to the auth client; change the webhook URL to ${apiOrigin}/v1/webhooks/buildbase; if agents use MCP, change the application token URL to ${apiOrigin}/v1/mcp/token.`,
    `Google: add the redirect URI ${apiOrigin}/v1/mailboxes/oauth/callback to each OAuth client; change any Gmail push subscription to the push endpoint the provider app now shows.`,
    `Open ${appOrigin}, sign in, and connect or reconnect one mailbox to check the OAuth round trip.`,
    "Once all of that works, remove the old workers.dev addresses from BuildBase and Google. Keep workers.dev on for the API Worker: the unsubscribe links in email already sent point at it.",
  ];
}
