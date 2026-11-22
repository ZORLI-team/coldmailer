/**
 * The flows the browser and the provider drive, for the mailboxes API's
 * tests: the OAuth start, the provider's return to the callback, a whole
 * OAuth connect, and an SMTP and IMAP body. Fake values only.
 */
import { APP_ORIGIN } from "../../../http/fixtures/http.ts";
import type { Id } from "@ce/core/ids";
import { call, send, type As } from "./mailboxes-api.ts";
import { provider } from "./scripted.ts";

/** Who started each OAuth state: the browser that comes back is signed in as them (CR-123). */
const starters = new Map<string, As>();

/** Starts the OAuth flow as the app does; answers the authorization URL's state. */
export async function start(as: As, providerAppId: string, visibility = "personal") {
  const response = await send("POST", "/v1/mailboxes/oauth/start", as, {
    providerAppId,
    visibility,
  });
  if (response.status !== 200) return { response, state: null };
  const { authorizationUrl } = await response.clone().json<{ authorizationUrl: string }>();
  const state = new URL(authorizationUrl).searchParams.get("state");
  if (state !== null) starters.set(state, as);
  return { response, state };
}

/**
 * The provider sending the browser back to the callback: by default the
 * browser of the member who started that state; `as` says otherwise (null:
 * nobody signed in).
 */
export function callback(query: Record<string, string>, as?: As | null) {
  const browser = as === undefined ? (starters.get(query["state"] ?? "") ?? null) : as;
  return call(`/v1/mailboxes/oauth/callback?${new URLSearchParams(query).toString()}`, browser);
}

/** Where the callback sent the person: the connect screen's query. */
export function landing(response: Response): URLSearchParams {
  const location = response.headers.get("Location");
  if (response.status !== 302 || location === null)
    throw new Error(`expected a redirect, got ${String(response.status)}`);
  const url = new URL(location);
  if (`${url.origin}${url.pathname}` !== `${APP_ORIGIN}/mailboxes/connect`)
    throw new Error(`unexpected redirect to ${location}`);
  return url.searchParams;
}

/** Connects a new address (`provider.address`) through OAuth, start to callback; answers the mailbox id. */
export async function connectOAuth(as: As, providerAppId: string, visibility = "personal") {
  provider.address = `sam.${crypto.randomUUID().slice(0, 8)}@trybrightside.example`;
  const { state } = await start(as, providerAppId, visibility);
  if (state === null) throw new Error("the OAuth start was refused");
  const query = landing(await callback({ state, code: `fake-code-${crypto.randomUUID()}` }));
  const id = query.get("connected");
  if (id === null) throw new Error(`not connected: ${query.get("problem") ?? "no answer"}`);
  return id as Id<"mbx">;
}

/** A valid SMTP and IMAP body; `overrides` change fields. */
export function smtpBody(overrides: Record<string, unknown> = {}) {
  return {
    address: `sam.${crypto.randomUUID().slice(0, 8)}@trybrightside.example`,
    password: `fake-app-password-${crypto.randomUUID()}`,
    smtp: { host: "smtp.fastmail.example", port: 465 },
    imap: { host: "imap.fastmail.example", port: 993 },
    visibility: "shared",
    ...overrides,
  };
}
