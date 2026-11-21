// T-025: Google's OAuth for Gmail mailboxes against the fake Google: the
// consent address with PKCE, the code exchange reading the account's
// address (AC-F018-1), the coordinator's refresh and the failures it acts
// on (docs/REFERENCE.md, Token lifecycle), and revocation (AC-F018-4).
import { createFakeGmail, FAKE_GOOGLE_CLIENT, s256 } from "@ce/testing";
import { describe, expect, it } from "vitest";
import { GMAIL_SCOPES } from "../manifest.ts";
import { googleOAuth } from "./google.ts";

const SAM = "sam@trybrightside.example";
const REDIRECT = "https://api.example/v1/mailboxes/oauth/callback";
const VERIFIER = "a-pkce-verifier-for-the-gmail-adapter-tests-0123456789abcdef";
const CLIENT = {
  clientId: FAKE_GOOGLE_CLIENT.clientId,
  clientSecret: FAKE_GOOGLE_CLIENT.clientSecret,
};

function setup() {
  const gmail = createFakeGmail();
  gmail.addAccount({ address: SAM, name: "Sam Rivera" });
  return { gmail, google: googleOAuth(gmail.fetch) };
}

/** Follows the consent address as the browser would; answers the code. */
async function consent({ gmail, google }: ReturnType<typeof setup>) {
  const url = google.connector.authorizationUrl({
    clientId: CLIENT.clientId,
    redirectUri: REDIRECT,
    state: "state-1",
    codeChallenge: await s256(VERIFIER),
  });
  const back = await gmail.fetch(url, { redirect: "manual" });
  return new URL(back.headers.get("location") ?? "").searchParams.get("code") ?? "";
}

const exchange = (
  world: ReturnType<typeof setup>,
  code: string,
  clientSecret: string = CLIENT.clientSecret,
) =>
  world.google.connector.exchangeCode({
    ...CLIENT,
    clientSecret,
    redirectUri: REDIRECT,
    code,
    codeVerifier: VERIFIER,
  });

/** A fetch answering every call with `status`. */
const answering = (status: number) => () =>
  Promise.resolve(Response.json({ error: "scripted" }, { status }));

describe("Google OAuth for Gmail mailboxes", () => {
  it("AC-F018-1 asks for offline access with PKCE S256 and the Gmail scopes", () => {
    const { google } = setup();
    const url = new URL(
      google.connector.authorizationUrl({
        clientId: CLIENT.clientId,
        redirectUri: REDIRECT,
        state: "state-1",
        codeChallenge: "challenge",
      }),
    );
    expect(`${url.origin}${url.pathname}`).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: CLIENT.clientId,
      redirect_uri: REDIRECT,
      response_type: "code",
      state: "state-1",
      code_challenge: "challenge",
      code_challenge_method: "S256",
      access_type: "offline",
      prompt: "consent",
      scope: GMAIL_SCOPES.join(" "),
    });
  });

  it("AC-F018-1 exchanges the code with the verifier and reads the account's address and name", async () => {
    const world = setup();
    const outcome = await exchange(world, await consent(world));
    expect(outcome).toMatchObject({
      kind: "exchanged",
      address: SAM,
      displayName: "Sam Rivera",
      scopes: GMAIL_SCOPES,
    });
    expect(outcome.kind === "exchanged" && outcome.expiresInSeconds > 0).toBe(true);
    expect(await exchange(world, "used-or-unknown")).toEqual({ kind: "invalid_grant" });
    expect(await exchange(world, await consent(world), "wrong-secret")).toEqual({
      kind: "invalid_client",
    });
  });

  it("T-025 refreshes with the issuing app until the grant is revoked", async () => {
    const world = setup();
    const outcome = await exchange(world, await consent(world));
    if (outcome.kind !== "exchanged") throw new Error("not exchanged");
    const request = { ...CLIENT, refreshToken: outcome.refreshToken };
    const refreshed = await world.google.refresher.refresh(request);
    expect(refreshed).toMatchObject({ kind: "refreshed", refreshToken: null });
    expect(refreshed.kind === "refreshed" && refreshed.accessToken !== outcome.accessToken).toBe(
      true,
    );
    expect(await world.google.refresher.refresh({ ...request, clientSecret: "wrong" })).toEqual({
      kind: "invalid_client",
    });
    expect(await world.google.connector.revoke({ token: outcome.refreshToken })).toEqual({
      kind: "revoked",
    });
    expect(await world.google.refresher.refresh(request)).toEqual({ kind: "invalid_grant" });
    expect(await world.google.connector.revoke({ token: "fake-unknown-token" })).toEqual({
      kind: "failed",
    });
  });

  it("T-025 a 429, a 5xx or an unreachable Google is transient; an unreadable answer is not trusted", async () => {
    const request = { ...CLIENT, refreshToken: "fake-refresh" };
    const refresh = (fetcher: typeof fetch) => googleOAuth(fetcher).refresher.refresh(request);
    expect(await refresh(answering(429))).toEqual({ kind: "transient", reason: "rate_limited" });
    expect(await refresh(answering(503))).toEqual({ kind: "transient", reason: "server_error" });
    expect(await refresh(() => Promise.reject(new TypeError("timed out")))).toEqual({
      kind: "transient",
      reason: "timeout",
    });
    await expect(refresh(() => Promise.resolve(Response.json({ ok: true })))).rejects.toMatchObject(
      {
        code: "mail.bad_response",
      },
    );
    await expect(refresh(answering(400))).rejects.toMatchObject({ code: "mail.rejected" });
    const offline = googleOAuth(() => Promise.reject(new TypeError("offline")));
    expect(await offline.connector.revoke({ token: "fake" })).toEqual({ kind: "failed" });
  });
});
