import { describe, expect, it } from "vitest";
import { createFakeGmail, FAKE_GOOGLE_CLIENT, s256 } from "./index.ts";

const SAM = "sam@sender.example";
const REDIRECT = "https://api.example/v1/mailboxes/oauth/callback";
const VERIFIER = "a-pkce-verifier-that-is-long-enough-for-the-fake-0123456789";

function setup() {
  const gmail = createFakeGmail();
  gmail.addAccount({ address: SAM, name: "Sam Sender" });
  return gmail;
}

async function consent(gmail: ReturnType<typeof setup>, verifier = VERIFIER) {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: FAKE_GOOGLE_CLIENT.clientId,
    redirect_uri: REDIRECT,
    response_type: "code",
    scope: "https://www.googleapis.com/auth/gmail.modify email",
    state: "state-1",
    code_challenge: await s256(verifier),
    code_challenge_method: "S256",
    login_hint: SAM,
  }).toString();
  const answer = await gmail.fetch(url, { redirect: "manual" });
  expect(answer.status).toBe(302);
  return new URL(answer.headers.get("location") ?? "");
}

function token(gmail: ReturnType<typeof setup>, fields: Record<string, string>) {
  return gmail.fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: FAKE_GOOGLE_CLIENT.clientId,
      client_secret: FAKE_GOOGLE_CLIENT.clientSecret,
      ...fields,
    }),
  });
}

const exchange = (gmail: ReturnType<typeof setup>, code: string, verifier = VERIFIER) =>
  token(gmail, {
    grant_type: "authorization_code",
    code,
    code_verifier: verifier,
    redirect_uri: REDIRECT,
  });

describe("the fake Google OAuth endpoints", () => {
  it("consent sends the browser back with a code and the state; the code is exchanged once, with PKCE", async () => {
    const gmail = setup();
    const back = await consent(gmail);
    expect(back.origin + back.pathname).toBe(REDIRECT);
    expect(back.searchParams.get("state")).toBe("state-1");
    const code = back.searchParams.get("code") ?? "";
    const tokens = (await (await exchange(gmail, code)).json()) as Record<string, unknown>;
    expect(tokens).toMatchObject({ token_type: "Bearer", expires_in: 3599 });
    expect(String(tokens["scope"])).toContain("gmail.modify");
    const again = await exchange(gmail, code);
    expect(again.status).toBe(400);
    expect(await again.json()).toMatchObject({ error: "invalid_grant" });

    const userinfo = await gmail.fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { authorization: `Bearer ${String(tokens["access_token"])}` },
    });
    expect(await userinfo.json()).toMatchObject({
      email: SAM,
      email_verified: true,
      name: "Sam Sender",
    });
  });

  it("refuses a wrong verifier, a wrong client secret, and says when consent is declined", async () => {
    const gmail = setup();
    const code = (await consent(gmail)).searchParams.get("code") ?? "";
    expect(await (await exchange(gmail, code, "another-verifier")).json()).toMatchObject({
      error: "invalid_grant",
    });
    const badClient = await token(gmail, {
      grant_type: "refresh_token",
      refresh_token: "x",
      client_secret: "wrong",
    });
    expect(badClient.status).toBe(401);
    expect(await badClient.json()).toMatchObject({ error: "invalid_client" });
    gmail.declineNextConsent();
    const declined = await consent(gmail);
    expect(declined.searchParams.get("error")).toBe("access_denied");
    expect(declined.searchParams.get("code")).toBeNull();
  });

  it("refreshes until the grant is revoked, then answers invalid_grant", async () => {
    const gmail = setup();
    const { refreshToken } = gmail.grant(SAM);
    const refreshed = await token(gmail, {
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    });
    expect(refreshed.status).toBe(200);
    expect(await refreshed.json()).not.toHaveProperty("refresh_token");
    const revoke = await gmail.fetch("https://oauth2.googleapis.com/revoke", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token: refreshToken }),
    });
    expect(revoke.status).toBe(200);
    const after = await token(gmail, { grant_type: "refresh_token", refresh_token: refreshToken });
    expect(await after.json()).toMatchObject({ error: "invalid_grant" });
    const unknown = await gmail.fetch("https://oauth2.googleapis.com/revoke?token=nope", {
      method: "POST",
    });
    expect(unknown.status).toBe(400);
  });

  it("an expired access token is refused by the API while its refresh token still works", async () => {
    const gmail = setup();
    const { accessToken, refreshToken } = gmail.grant(SAM);
    gmail.expireAccessTokens(SAM);
    const profile = await gmail.fetch("https://gmail.googleapis.com/gmail/v1/users/me/profile", {
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(profile.status).toBe(401);
    const refreshed = await token(gmail, {
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    });
    expect(refreshed.status).toBe(200);
    gmail.revokeGrants(SAM);
    const revoked = await token(gmail, {
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    });
    expect(revoked.status).toBe(400);
  });
});
