/**
 * The Microsoft identity platform's v2.0 endpoints, faked: the consent
 * screen (which signs in at once and sends the browser back with a code)
 * and the token endpoint (code exchange with PKCE, and refresh, which
 * rotates the refresh token). Any tenant segment is accepted.
 */
import { Hono } from "hono";
import type { GraphCore } from "./core.ts";

function oauthError(error: string, status: 400 | 401) {
  return Response.json(
    { error, error_description: `AADSTS00000: Fake Microsoft: ${error}`, error_codes: [0] },
    { status },
  );
}

export function oauthRoutes(core: GraphCore): Hono {
  const app = new Hono();

  app.get("/:tenant/oauth2/v2.0/authorize", (c) => {
    const query = new URL(c.req.url).searchParams;
    const clientId = query.get("client_id") ?? "";
    const redirectUri = query.get("redirect_uri") ?? "";
    const challenge = query.get("code_challenge") ?? "";
    if (!core.tokens.clients.has(clientId) || redirectUri === "")
      return c.text("AADSTS700016: application not found", 400);
    if (query.get("code_challenge_method") !== "S256" || challenge === "")
      return c.text("AADSTS50148: PKCE S256 required by this fake", 400);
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
    return c.redirect(back.toString(), 302);
  });

  app.post("/:tenant/oauth2/v2.0/token", async (c) => {
    const form = new URLSearchParams(await c.req.text());
    const clientId = form.get("client_id") ?? "";
    const client = core.tokens.clients.get(clientId);
    if (!client || client.clientSecret !== form.get("client_secret"))
      return oauthError("invalid_client", 401);
    const grantType = form.get("grant_type");
    let tokens;
    if (grantType === "authorization_code") {
      const code = await core.tokens.takeCode(
        form.get("code") ?? "",
        clientId,
        form.get("redirect_uri") ?? "",
        form.get("code_verifier") ?? "",
      );
      if (code === null) return oauthError("invalid_grant", 400);
      tokens = core.tokens.grant(code.address, clientId, code.scopes);
    } else if (grantType === "refresh_token") {
      tokens = core.tokens.refresh(form.get("refresh_token") ?? "", clientId);
      if (tokens === null) return oauthError("invalid_grant", 400);
    } else return oauthError("unsupported_grant_type", 400);
    return c.json({
      token_type: "Bearer",
      scope: tokens.scopes.join(" "),
      expires_in: tokens.expiresInSeconds,
      access_token: tokens.accessToken,
      refresh_token: tokens.refreshToken,
    });
  });

  return app;
}
