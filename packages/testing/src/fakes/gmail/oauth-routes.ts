/**
 * Google's OAuth endpoints, faked: the consent screen (which signs in at
 * once and sends the browser back with a code), the code exchange with PKCE,
 * refresh, revocation, userinfo and the signing certificates.
 */
import { Hono } from "hono";
import { unixSeconds } from "../../clock/index.ts";
import type { GmailCore } from "./core.ts";
import { GOOGLE_ISSUER } from "./google-jwt.ts";

/** What Google answers for an OAuth failure: `{ error, error_description }`. */
function oauthError(error: string, status: 400 | 401) {
  return Response.json({ error, error_description: `Fake Google: ${error}` }, { status });
}

async function formOf(request: Request): Promise<URLSearchParams> {
  const params = new URLSearchParams(new URL(request.url).search);
  const type = request.headers.get("content-type") ?? "";
  if (type.includes("application/x-www-form-urlencoded"))
    for (const [key, value] of new URLSearchParams(await request.text())) params.set(key, value);
  return params;
}

export function oauthRoutes(core: GmailCore): Hono {
  const app = new Hono();

  app.get("/o/oauth2/v2/auth", (c) => {
    const query = new URL(c.req.url).searchParams;
    const clientId = query.get("client_id") ?? "";
    const redirectUri = query.get("redirect_uri") ?? "";
    const challenge = query.get("code_challenge") ?? "";
    if (!core.tokens.clients.has(clientId) || redirectUri === "")
      return c.text("Error 401: invalid_client", 401);
    if (query.get("code_challenge_method") !== "S256" || challenge === "")
      return c.text("Error 400: invalid_request (PKCE S256 required by this fake)", 400);
    const back = new URL(redirectUri);
    const state = query.get("state");
    if (state !== null) back.searchParams.set("state", state);
    const hint = query.get("login_hint")?.toLowerCase();
    const account = hint
      ? core.world.accounts.get(hint)
      : core.world.accounts.values().next().value;
    if (core.declineConsent || !account) {
      core.declineConsent = false;
      back.searchParams.set("error", "access_denied");
      return c.redirect(back.toString(), 302);
    }
    const scopes = (query.get("scope") ?? "").split(/\s+/).filter(Boolean);
    const code = core.tokens.issueCode({
      clientId,
      address: account.address,
      scopes,
      redirectUri,
      challenge,
    });
    back.searchParams.set("code", code);
    back.searchParams.set("scope", scopes.join(" "));
    return c.redirect(back.toString(), 302);
  });

  app.post("/token", async (c) => {
    const form = await formOf(c.req.raw);
    const client = core.tokens.clients.get(form.get("client_id") ?? "");
    if (!client || client.clientSecret !== form.get("client_secret"))
      return oauthError("invalid_client", 401);
    const grantType = form.get("grant_type");
    if (grantType === "authorization_code") {
      const code = await core.tokens.takeCode(
        form.get("code") ?? "",
        client.clientId,
        form.get("redirect_uri") ?? "",
        form.get("code_verifier") ?? "",
      );
      if (!code) return oauthError("invalid_grant", 400);
      const issued = core.tokens.grant(code.address, client.clientId, code.scopes);
      const account = core.world.accounts.get(code.address);
      const now = unixSeconds(core.clock);
      const idToken = await core.signer.sign({
        iss: GOOGLE_ISSUER,
        aud: client.clientId,
        sub: `fake-${code.address}`,
        email: code.address,
        email_verified: true,
        name: account?.name,
        iat: now,
        exp: now + issued.expiresInSeconds,
      });
      return c.json({
        access_token: issued.accessToken,
        expires_in: issued.expiresInSeconds,
        refresh_token: issued.refreshToken,
        scope: issued.scopes.join(" "),
        token_type: "Bearer",
        id_token: idToken,
      });
    }
    if (grantType === "refresh_token") {
      const grant = core.tokens.refreshGrant(form.get("refresh_token") ?? "");
      if (!grant || grant.clientId !== client.clientId) return oauthError("invalid_grant", 400);
      const issued = core.tokens.accessFor(grant);
      return c.json({
        access_token: issued.accessToken,
        expires_in: issued.expiresInSeconds,
        scope: issued.scopes.join(" "),
        token_type: "Bearer",
      });
    }
    return oauthError("unsupported_grant_type", 400);
  });

  app.post("/revoke", async (c) => {
    const form = await formOf(c.req.raw);
    return core.tokens.revoke(form.get("token") ?? "")
      ? c.json({})
      : oauthError("invalid_token", 400);
  });

  const userinfo = (c: { req: { header(name: string): string | undefined } }) => {
    const token = /^Bearer (.+)$/.exec(c.req.header("authorization") ?? "")?.[1] ?? "";
    const grant = core.tokens.accessGrant(token);
    if (!grant) return oauthError("invalid_token", 401);
    const account = core.world.accounts.get(grant.address);
    return Response.json({
      sub: `fake-${grant.address}`,
      email: grant.address,
      email_verified: true,
      name: account?.name,
    });
  };
  app.get("/v1/userinfo", (c) => userinfo(c));
  app.get("/oauth2/v3/userinfo", (c) => userinfo(c));
  app.get("/oauth2/v3/certs", async (c) => c.json(await core.signer.jwks()));
  return app;
}
