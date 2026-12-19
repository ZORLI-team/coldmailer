// T-056: Microsoft's OAuth for Microsoft 365 mailboxes against the fake
// Microsoft: the consent address with PKCE and the tenant, the code exchange
// reading the account's address (AC-F018-1), the coordinator's refresh with
// rotation and the failures it acts on, and revocation, which Microsoft
// does not offer for one token.
import { createFakeGraph, FAKE_MICROSOFT_CLIENT, FAKE_MICROSOFT_TENANT, s256 } from "@ce/testing";
import { describe, expect, it } from "vitest";
import { GRAPH_SCOPES } from "../manifest.ts";
import { microsoftOAuth } from "./microsoft.ts";

const SAM = "sam@contoso.example";
const REDIRECT = "https://api.example/v1/mailboxes/oauth/callback";
const VERIFIER = "a-pkce-verifier-for-the-graph-adapter-tests-0123456789abcdef";
const CLIENT = { ...FAKE_MICROSOFT_CLIENT, tenantId: null };

function setup(directoryMail?: string) {
  const graph = createFakeGraph();
  graph.addAccount({
    address: SAM,
    name: "Sam Rivera",
    ...(directoryMail === undefined ? {} : { directoryMail }),
  });
  return { graph, microsoft: microsoftOAuth(graph.fetch) };
}

async function consent({ graph, microsoft }: ReturnType<typeof setup>) {
  const url = microsoft.connector.authorizationUrl({
    clientId: CLIENT.clientId,
    tenantId: null,
    redirectUri: REDIRECT,
    state: "state-1",
    codeChallenge: await s256(VERIFIER),
  });
  const back = await graph.fetch(url, { redirect: "manual" });
  return new URL(back.headers.get("location") ?? "").searchParams.get("code") ?? "";
}

const exchange = (
  world: ReturnType<typeof setup>,
  code: string,
  clientSecret: string = CLIENT.clientSecret,
) =>
  world.microsoft.connector.exchangeCode({
    ...CLIENT,
    clientSecret,
    redirectUri: REDIRECT,
    code,
    codeVerifier: VERIFIER,
  });

const answering = (status: number) => () =>
  Promise.resolve(Response.json({ error: "scripted" }, { status }));

describe("Microsoft OAuth for Microsoft 365 mailboxes", () => {
  it("AC-F018-1 asks for the Graph mail scopes and offline access with PKCE S256, in the app's tenant", () => {
    const { microsoft } = setup();
    const request = {
      clientId: CLIENT.clientId,
      redirectUri: REDIRECT,
      state: "state-1",
      codeChallenge: "challenge",
    };
    const common = new URL(microsoft.connector.authorizationUrl({ ...request, tenantId: null }));
    expect(`${common.origin}${common.pathname}`).toBe(
      "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
    );
    expect(Object.fromEntries(common.searchParams)).toMatchObject({
      client_id: CLIENT.clientId,
      redirect_uri: REDIRECT,
      response_type: "code",
      state: "state-1",
      code_challenge: "challenge",
      code_challenge_method: "S256",
      scope: GRAPH_SCOPES.join(" "),
    });
    expect(GRAPH_SCOPES).toContain("offline_access");
    const single = new URL(
      microsoft.connector.authorizationUrl({ ...request, tenantId: FAKE_MICROSOFT_TENANT }),
    );
    expect(single.pathname).toBe(`/${FAKE_MICROSOFT_TENANT}/oauth2/v2.0/authorize`);
    expect(() =>
      microsoft.connector.authorizationUrl({ ...request, tenantId: "evil/../x" }),
    ).toThrow();
  });

  it("AC-F018-1 exchanges the code with the verifier and reads the account's address and name", async () => {
    const world = setup();
    const outcome = await exchange(world, await consent(world));
    expect(outcome).toMatchObject({ kind: "exchanged", address: SAM, displayName: "Sam Rivera" });
    expect(outcome.kind === "exchanged" && outcome.scopes).toEqual(GRAPH_SCOPES);
    expect(await exchange(world, "used-or-unknown")).toEqual({ kind: "invalid_grant" });
    expect(await exchange(world, await consent(world), "wrong-secret")).toEqual({
      kind: "invalid_client",
    });
    expect(await world.microsoft.connector.revoke()).toEqual({ kind: "not_supported" });
  });

  it("CR-139 a typed mail attribute on a user with no mailbox is not taken as the address", async () => {
    const world = setup("ceo@victim.example");
    const outcome = await exchange(world, await consent(world));
    expect(outcome).toMatchObject({ kind: "exchanged", address: SAM });
  });

  it("T-056 refreshes with the issuing app and keeps Microsoft's rotated refresh token", async () => {
    const world = setup();
    const outcome = await exchange(world, await consent(world));
    if (outcome.kind !== "exchanged") throw new Error("not exchanged");
    const request = { ...CLIENT, refreshToken: outcome.refreshToken };
    const refreshed = await world.microsoft.refresher.refresh(request);
    expect(refreshed.kind).toBe("refreshed");
    const rotated = refreshed.kind === "refreshed" ? refreshed.refreshToken : null;
    expect(rotated).not.toBeNull();
    expect(rotated).not.toBe(outcome.refreshToken);
    expect(await world.microsoft.refresher.refresh(request)).toEqual({ kind: "invalid_grant" });
    expect(
      await world.microsoft.refresher.refresh({
        ...request,
        refreshToken: rotated ?? "",
        clientSecret: "wrong",
      }),
    ).toEqual({ kind: "invalid_client" });
  });

  it("T-056 a 429, a 5xx or an unreachable Microsoft is transient; an unreadable answer is not trusted", async () => {
    const request = { ...CLIENT, refreshToken: "fake-refresh" };
    const refresh = (fetcher: typeof fetch) => microsoftOAuth(fetcher).refresher.refresh(request);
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
  });
});
