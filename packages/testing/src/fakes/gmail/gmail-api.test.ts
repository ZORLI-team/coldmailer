import { describe, expect, it } from "vitest";
import { MS_PER_SECOND } from "@ce/core/time";
import { FakeClock } from "../../clock/index.ts";
import { fromBase64Url, toBase64Url, textBytes } from "./headers.ts";
import { createFakeGmail, FAKE_GOOGLE_ACCESS_TOKEN_SECONDS, GOOGLE_JWKS_URL } from "./index.ts";

const SAM = "sam@sender.example";
const DANA = "dana@prospect.example";
const API = "https://gmail.googleapis.com/gmail/v1/users/me";

function message(lines: Record<string, string>, body = "Hello"): string {
  const head = Object.entries(lines).map(([name, value]) => `${name}: ${value}`);
  return [...head, "Content-Type: text/plain; charset=utf-8", "", body, ""].join("\r\n");
}

function setup() {
  const clock = new FakeClock();
  const gmail = createFakeGmail({ clock });
  gmail.addAccount({ address: SAM, name: "Sam Sender" });
  gmail.addAccount({ address: DANA, name: "Dana Prospect" });
  const token = gmail.grant(SAM).accessToken;
  const call = (path: string, init: RequestInit = {}) =>
    gmail.fetch(`${API}${path}`, {
      ...init,
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    });
  return { clock, gmail, token, call };
}

async function json(response: Promise<Response> | Response): Promise<Record<string, unknown>> {
  return (await (await response).json()) as Record<string, unknown>;
}

async function send(call: ReturnType<typeof setup>["call"], raw: string, threadId?: string) {
  const body = JSON.stringify({
    raw: toBase64Url(textBytes(raw)),
    ...(threadId ? { threadId } : {}),
  });
  return json(call("/messages/send", { method: "POST", body }));
}

const first = message({
  From: SAM,
  To: DANA,
  Subject: "Onboarding",
  "Message-ID": "<first@sender.example>",
});

describe("the fake Gmail API", () => {
  it("AC-F019-1 a reply joins the thread only with its threadId, its references and the same subject", async () => {
    const { gmail, call } = setup();
    const sent = await send(call, first);
    const threadId = String(sent["threadId"]);
    expect(sent["labelIds"]).toEqual(["SENT"]);
    const reply = (id: string, extra: Record<string, string>) =>
      message({ From: SAM, To: DANA, "Message-ID": id, ...extra });
    const threaded = await send(
      call,
      reply("<r1@sender.example>", {
        Subject: "Re: Onboarding",
        "In-Reply-To": "<first@sender.example>",
        References: "<first@sender.example>",
      }),
      threadId,
    );
    expect(threaded["threadId"]).toBe(threadId);
    const noThreadId = await send(
      call,
      reply("<r2@sender.example>", {
        Subject: "Re: Onboarding",
        References: "<first@sender.example>",
      }),
    );
    expect(noThreadId["threadId"]).not.toBe(threadId);
    const noHeaders = await send(
      call,
      reply("<r3@sender.example>", { Subject: "Re: Onboarding" }),
      threadId,
    );
    expect(noHeaders["threadId"]).not.toBe(threadId);
    const otherSubject = await send(
      call,
      reply("<r4@sender.example>", { Subject: "Pricing", References: "<first@sender.example>" }),
      threadId,
    );
    expect(otherSubject["threadId"]).not.toBe(threadId);
    expect(gmail.submitted(SAM)).toHaveLength(5);
    expect(gmail.findByMessageId(SAM, "<r1@sender.example>")?.threadId).toBe(threadId);
  });

  it("AC-F019-1 keeps the sender's Message-ID, delivers to accounts it knows, and threads their reply", async () => {
    const { gmail, call } = setup();
    const sent = await send(call, first);
    expect(gmail.labelled(DANA, "INBOX")).toHaveLength(1);
    const theirs = await gmail.deliver(
      SAM,
      message({
        From: DANA,
        To: SAM,
        Subject: "RE: Onboarding",
        "Message-ID": "<theirs@prospect.example>",
        "In-Reply-To": "<first@sender.example>",
      }),
    );
    expect(theirs.threadId).toBe(sent["threadId"]);
    const thread = await json(
      call(`/threads/${String(sent["threadId"])}?format=metadata&metadataHeaders=Message-ID`),
    );
    const messages = thread["messages"] as {
      payload: { headers: { name: string; value: string }[] };
    }[];
    expect(messages.map((m) => m.payload.headers[0]?.value)).toEqual([
      "<first@sender.example>",
      "<theirs@prospect.example>",
    ]);
    const raw = await json(call(`/messages/${theirs.id}?format=raw`));
    expect(
      new TextDecoder().decode(fromBase64Url(String(raw["raw"])) ?? new Uint8Array()),
    ).toContain("<theirs@prospect.example>");
    const found = await json(call("/messages?q=rfc822msgid:theirs@prospect.example"));
    expect(found["messages"]).toEqual([{ id: theirs.id, threadId: theirs.threadId }]);
  });

  it("AC-F019-2 lists history after a stored position, in pages, with the current history id", async () => {
    const { gmail, call } = setup();
    const start = String((await json(call("/profile")))["historyId"]);
    for (const n of [1, 2, 3])
      await gmail.deliver(
        SAM,
        message({ From: DANA, To: SAM, Subject: `M${n}`, "Message-ID": `<m${n}@p.example>` }),
      );
    const page1 = await json(call(`/history?startHistoryId=${start}&maxResults=2`));
    expect(page1["history"]).toHaveLength(2);
    const page2 = await json(
      call(
        `/history?startHistoryId=${start}&maxResults=2&pageToken=${String(page1["nextPageToken"])}`,
      ),
    );
    expect(page2["history"]).toHaveLength(1);
    expect(page2["nextPageToken"]).toBeUndefined();
    const last = await json(call(`/history?startHistoryId=${String(page2["historyId"])}`));
    expect(last["history"]).toEqual([]);
    const added = (
      page1["history"] as { messagesAdded: { message: { labelIds: string[] } }[] }[]
    )[0];
    expect(added?.messagesAdded[0]?.message.labelIds).toEqual(["INBOX", "UNREAD"]);
  });

  it("AC-F019-3 an expired history position answers 404; the profile gives a fresh one", async () => {
    const { gmail, call } = setup();
    const start = String((await json(call("/profile")))["historyId"]);
    gmail.expireHistory(SAM);
    expect((await call(`/history?startHistoryId=${start}`)).status).toBe(404);
    const fresh = String((await json(call("/profile")))["historyId"]);
    expect((await call(`/history?startHistoryId=${fresh}`)).status).toBe(200);
  });

  it("AC-F019-2 builds a Pub/Sub push signed by the fake Google key, and watch answers its expiry", async () => {
    const { clock, gmail, call } = setup();
    const watch = await json(
      call("/watch", {
        method: "POST",
        body: JSON.stringify({ topicName: "projects/p/topics/gmail" }),
      }),
    );
    expect(Number(watch["expiration"])).toBeGreaterThan(clock.now());
    const endpoint = "https://api.example/v1/webhooks/gmail";
    const push = await gmail.pushNotification({ address: SAM, endpoint });
    const body = (await push.json()) as { message: { data: string } };
    expect(JSON.parse(atob(body.message.data))).toEqual({
      emailAddress: SAM,
      historyId: Number(watch["historyId"]),
    });
    const [header, claims, signature] = (push.headers.get("authorization") ?? "")
      .slice(7)
      .split(".");
    const decoded: unknown = JSON.parse(
      new TextDecoder().decode(fromBase64Url(claims ?? "") ?? new Uint8Array()),
    );
    expect(decoded).toMatchObject({
      aud: endpoint,
      iss: "https://accounts.google.com",
      email_verified: true,
    });
    const jwks = (await json(gmail.fetch(GOOGLE_JWKS_URL))) as { keys: Record<string, unknown>[] };
    const key = await crypto.subtle.importKey(
      "jwk",
      jwks.keys[0] ?? {},
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );
    const valid = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      key,
      fromBase64Url(signature ?? "") ?? new Uint8Array(),
      textBytes(`${header}.${claims}`),
    );
    expect(valid).toBe(true);
  });

  it("answers 401 without a live token, 403 without a fitting scope, and scripted failures first", async () => {
    const { clock, gmail, call } = setup();
    expect((await gmail.fetch(`${API}/profile`)).status).toBe(401);
    const readOnly = gmail.grant(SAM, {
      scopes: ["https://www.googleapis.com/auth/gmail.readonly"],
    });
    const sendWithReadOnly = await gmail.fetch(`${API}/messages/send`, {
      method: "POST",
      headers: { authorization: `Bearer ${readOnly.accessToken}` },
      body: JSON.stringify({ raw: toBase64Url(textBytes(first)) }),
    });
    expect(sendWithReadOnly.status).toBe(403);
    gmail.failNext(429);
    expect((await call("/profile")).status).toBe(429);
    expect((await call("/profile")).status).toBe(200);
    clock.advance(FAKE_GOOGLE_ACCESS_TOKEN_SECONDS * MS_PER_SECOND);
    expect((await call("/profile")).status).toBe(401);
  });

  it("answers only Google's hosts and records whether each request used https", async () => {
    const { gmail, call } = setup();
    await expect(gmail.fetch("https://example.com/")).rejects.toThrow(TypeError);
    await call("/profile");
    await gmail.fetch("http://gmail.googleapis.com/gmail/v1/users/me/profile");
    expect(gmail.requests.map((request) => request.secure)).toEqual([true, false]);
  });
});
