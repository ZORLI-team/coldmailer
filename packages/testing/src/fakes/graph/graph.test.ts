// T-056: the fake Microsoft 365 the Graph adapter is tested against: the
// identity platform's consent and tokens, Graph's mail endpoints (MIME
// sends, the reply action, delta rounds), subscriptions with their URL
// validation, and the notifications Graph POSTs.
import { describe, expect, it } from "vitest";
import { FakeClock } from "../../clock/index.ts";
import { s256 } from "../gmail/tokens.ts";
import { textBytes, toBase64Url } from "../gmail/headers.ts";
import { createFakeGraph, FAKE_MICROSOFT_CLIENT, type WebhookFetch } from "./index.ts";

const SAM = "sam@contoso.example";
const DANA = "dana@prospect.example";
const API = "https://graph.microsoft.com/v1.0";
const HOUR = 3_600_000;

function message(lines: Record<string, string>, body = "Hello"): string {
  const head = Object.entries(lines).map(([name, value]) => `${name}: ${value}`);
  return [...head, "Content-Type: text/plain; charset=utf-8", "", body, ""].join("\r\n");
}

function setup(webhook?: WebhookFetch) {
  const clock = new FakeClock(Date.UTC(2026, 10, 19, 9));
  const graph = createFakeGraph({ clock, ...(webhook ? { webhook } : {}) });
  graph.addAccount({ address: SAM, name: "Sam Sender" });
  const token = graph.grant(SAM).accessToken;
  const call = (path: string, init: RequestInit & { prefer?: string } = {}) =>
    graph.fetch(path.startsWith("https:") ? path : `${API}${path}`, {
      ...init,
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": init.body === undefined ? "application/json" : "text/plain",
        ...(init.prefer ? { prefer: init.prefer } : {}),
      },
    });
  return { clock, graph, call };
}

const mime = (raw: string) => toBase64Url(textBytes(raw));
type Page = { value: { id: string; conversationId: string }[]; [link: string]: unknown };

describe("the fake Microsoft Graph", () => {
  it("AC-F044-1 a reply action keeps the replied message's conversation; sendMail starts one", async () => {
    const { graph, call } = setup();
    const first = message({
      From: SAM,
      To: DANA,
      Subject: "Hi",
      "Message-ID": "<a@contoso.example>",
    });
    expect((await call("/me/sendMail", { method: "POST", body: mime(first) })).status).toBe(202);
    const theirs = await graph.deliver(
      SAM,
      message({
        From: DANA,
        To: SAM,
        Subject: "Re: Hi",
        "Message-ID": "<b@prospect.example>",
        "In-Reply-To": "<a@contoso.example>",
      }),
    );
    const sent = graph.findByMessageId(SAM, "<a@contoso.example>");
    expect(theirs.conversationId).toBe(sent?.conversationId);
    const reply = message({
      From: SAM,
      To: DANA,
      Subject: "Re: Hi",
      "Message-ID": "<c@contoso.example>",
    });
    expect(
      (await call(`/me/messages/${theirs.id}/reply`, { method: "POST", body: mime(reply) })).status,
    ).toBe(202);
    expect(graph.findByMessageId(SAM, "<c@contoso.example>")?.conversationId).toBe(
      theirs.conversationId,
    );
    expect(graph.submissions(SAM).map((entry) => entry.via)).toEqual(["sendMail", "reply"]);
    expect(graph.folder(SAM, "sentitems")).toHaveLength(2);
    const found = (await (
      await call(
        `/me/messages?$filter=${encodeURIComponent("internetMessageId eq '<b@prospect.example>'")}`,
      )
    ).json()) as Page;
    expect(found.value.map((entry) => entry.id)).toEqual([theirs.id]);
    expect(await (await call(`/me/messages/${theirs.id}/$value`)).text()).toContain("Re: Hi");
  });

  it("AC-F044-4 reads a folder's changes in delta rounds, in pages, and expires its tokens", async () => {
    const { clock, graph, call } = setup();
    await graph.deliver(SAM, message({ From: DANA, To: SAM, Subject: "Old" }));
    clock.advance(HOUR / 2);
    const since = new Date(clock.now()).toISOString();
    const start = (await (
      await call(`/me/mailFolders/inbox/messages/delta?$filter=receivedDateTime ge ${since}`)
    ).json()) as Page;
    expect(start.value).toEqual([]);
    for (const subject of ["One", "Two", "Three"])
      await graph.deliver(SAM, message({ From: DANA, To: SAM, Subject: subject }));
    const first = (await (
      await call(String(start["@odata.deltaLink"]), { prefer: "odata.maxpagesize=2" })
    ).json()) as Page;
    expect(first.value).toHaveLength(2);
    const second = (await (
      await call(String(first["@odata.nextLink"]), { prefer: "odata.maxpagesize=2" })
    ).json()) as Page;
    expect(second.value).toHaveLength(1);
    expect(second["@odata.deltaLink"]).toEqual(expect.any(String));
    graph.expireDelta(SAM);
    expect((await call(String(second["@odata.deltaLink"]))).status).toBe(410);
  });

  it("AC-F044-3 validates a subscription's URLs by echoing the token, and carries its clientState", async () => {
    const echoed: string[] = [];
    const webhook: WebhookFetch = (request) => {
      const token = new URL(request.url).searchParams.get("validationToken") ?? "";
      echoed.push(new URL(request.url).pathname);
      return Promise.resolve(new Response(token, { headers: { "content-type": "text/plain" } }));
    };
    const { clock, graph, call } = setup(webhook);
    const body = {
      changeType: "created",
      notificationUrl: "https://api.example/v1/webhooks/graph/notifications",
      lifecycleNotificationUrl: "https://api.example/v1/webhooks/graph/lifecycle",
      resource: "me/mailFolders('inbox')/messages",
      expirationDateTime: new Date(clock.now() + 48 * HOUR).toISOString(),
      clientState: "secret-state",
    };
    const created = await call("/subscriptions", {
      method: "POST",
      body: JSON.stringify(body),
      headers: {},
    });
    expect(created.status).toBe(201);
    expect(echoed).toEqual(["/v1/webhooks/graph/notifications", "/v1/webhooks/graph/lifecycle"]);
    const [subscription] = graph.subscriptions(SAM);
    await graph.deliver(SAM, message({ From: DANA, To: SAM, Subject: "New" }));
    const [change] = graph.changeNotifications(SAM);
    expect(await change?.json()).toMatchObject({
      value: [
        { subscriptionId: subscription?.id, clientState: "secret-state", changeType: "created" },
      ],
    });
    const lifecycle = graph.lifecycleNotification(subscription?.id ?? "", "subscriptionRemoved");
    expect(new URL(lifecycle.url).pathname).toBe("/v1/webhooks/graph/lifecycle");
    expect(graph.subscriptions(SAM)).toEqual([]);
    graph.useWebhook(() => Promise.resolve(new Response("wrong")));
    const refused = await call("/subscriptions", { method: "POST", body: JSON.stringify(body) });
    expect(refused.status).toBe(400);
  });

  it("AC-F044-2 renews and reauthorizes a subscription within Outlook's longest lifetime", async () => {
    const { clock, graph, call } = setup();
    const at = (hours: number) => new Date(clock.now() + hours * HOUR).toISOString();
    const body = (hours: number) =>
      JSON.stringify({
        changeType: "created",
        notificationUrl: "https://api.example/n",
        resource: "me/messages",
        expirationDateTime: at(hours),
      });
    expect((await call("/subscriptions", { method: "POST", body: body(100) })).status).toBe(400);
    const created = (await (
      await call("/subscriptions", { method: "POST", body: body(48) })
    ).json()) as { id: string };
    graph.lifecycleNotification(created.id, "reauthorizationRequired");
    expect(graph.subscriptions(SAM)[0]?.reauthorizationRequired).toBe(true);
    expect(
      (await call(`/subscriptions/${created.id}/reauthorize`, { method: "POST" })).status,
    ).toBe(204);
    const renewed = await call(`/subscriptions/${created.id}`, {
      method: "PATCH",
      body: JSON.stringify({ expirationDateTime: at(70) }),
    });
    expect(renewed.status).toBe(200);
    clock.advance(71 * HOUR);
    expect((await call(`/subscriptions/${created.id}`)).status).toBe(401);
    graph.addAccount({ address: SAM });
    const fresh = graph.grant(SAM).accessToken;
    const read = await graph.fetch(`${API}/subscriptions/${created.id}`, {
      headers: { authorization: `Bearer ${fresh}` },
    });
    expect(read.status).toBe(404);
  });

  it("T-056 signs in with PKCE, refreshes with rotation, and fails scripted calls and other hosts", async () => {
    const { graph, call } = setup();
    const verifier = "a-pkce-verifier-for-the-fake-graph-tests-0123456789abcdef";
    const consent = await graph.fetch(
      `https://login.microsoftonline.com/common/oauth2/v2.0/authorize?client_id=${FAKE_MICROSOFT_CLIENT.clientId}&redirect_uri=https://api.example/cb&code_challenge=${await s256(verifier)}&code_challenge_method=S256&scope=offline_access`,
      { redirect: "manual" },
    );
    const code = new URL(consent.headers.get("location") ?? "").searchParams.get("code") ?? "";
    const token = (form: Record<string, string>) =>
      graph.fetch("https://login.microsoftonline.com/common/oauth2/v2.0/token", {
        method: "POST",
        body: new URLSearchParams({
          client_id: FAKE_MICROSOFT_CLIENT.clientId,
          client_secret: FAKE_MICROSOFT_CLIENT.clientSecret,
          ...form,
        }),
      });
    const exchanged = (await (
      await token({
        grant_type: "authorization_code",
        code,
        redirect_uri: "https://api.example/cb",
        code_verifier: verifier,
      })
    ).json()) as { refresh_token: string };
    const refreshed = await token({
      grant_type: "refresh_token",
      refresh_token: exchanged.refresh_token,
    });
    expect(refreshed.status).toBe(200);
    expect(
      (await token({ grant_type: "refresh_token", refresh_token: exchanged.refresh_token })).status,
    ).toBe(400);
    graph.failNext(429);
    expect((await call("/me")).status).toBe(429);
    expect((await call("/me")).status).toBe(200);
    await expect(graph.fetch("https://example.com/")).rejects.toThrow(TypeError);
    expect(graph.requests.every((request) => request.secure)).toBe(true);
  });
});
