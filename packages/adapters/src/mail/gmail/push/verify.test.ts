// T-025: a Gmail push is verified before it wakes anything (AC-F019-2,
// CL-SEC-03): Pub/Sub's Google-signed token must match Google's keys, be
// meant for this endpoint, unexpired, and name a Google service account.
// Against the fake Google, which signs pushes as Pub/Sub does.
import { AppError } from "@ce/core/errors";
import { MS_PER_HOUR } from "@ce/core/time";
import {
  createFakeGmail,
  FakeClock,
  FAKE_PUBSUB_SERVICE_ACCOUNT,
  GOOGLE_ISSUER,
} from "@ce/testing";
import { describe, expect, it } from "vitest";
import { parseGmailPush } from "./message.ts";
import { verifyPushToken } from "./verify.ts";

const SAM = "sam@trybrightside.example";
const ENDPOINT = "https://api.example/v1/webhooks/gmail/instance/app_01jf00000000000000000000";

function setup() {
  const clock = new FakeClock(Date.UTC(2026, 10, 16, 9));
  const gmail = createFakeGmail({ clock });
  gmail.addAccount({ address: SAM });
  const options = { audience: ENDPOINT, fetch: gmail.fetch, now: () => clock.now() };
  return { clock, gmail, options };
}

async function reasonOf(call: () => Promise<unknown>): Promise<unknown> {
  try {
    await call();
  } catch (error) {
    if (error instanceof AppError && error.code === "gmail.push_unverified")
      return error.details["reason"];
    throw error;
  }
  return null;
}

function claims(clock: FakeClock, overrides: Record<string, unknown> = {}) {
  const now = Math.floor(clock.now() / 1000);
  return {
    iss: GOOGLE_ISSUER,
    aud: ENDPOINT,
    email: FAKE_PUBSUB_SERVICE_ACCOUNT,
    email_verified: true,
    iat: now,
    exp: now + 3600,
    ...overrides,
  };
}

describe("Gmail push verification", () => {
  it("AC-F019-2 accepts a push Pub/Sub signed for this endpoint, then reads the mailbox and history id", async () => {
    const { gmail, options } = setup();
    const request = await gmail.pushNotification({ address: SAM, endpoint: ENDPOINT });
    const verified = await verifyPushToken(request.headers.get("authorization"), options);
    expect(verified.serviceAccount).toBe(FAKE_PUBSUB_SERVICE_ACCOUNT);
    const push = parseGmailPush(await request.json());
    expect(push.address).toBe(SAM);
    expect(push.historyId).toMatch(/^\d+$/);
    expect(push.messageId).toEqual(expect.any(String));
  });

  it("AC-F019-2 CL-SEC-03 refuses a missing, malformed or forged token", async () => {
    const { gmail, options, clock } = setup();
    expect(await reasonOf(() => verifyPushToken(null, options))).toBe("missing");
    expect(await reasonOf(() => verifyPushToken("Bearer not.a-jwt", options))).toBe("malformed");
    const good = await gmail.signGoogleToken(claims(clock));
    const [head, , sig] = good.split(".");
    const forgedBody = btoa(JSON.stringify(claims(clock, { email: "me@evil.example" })))
      .replace(/=+$/, "")
      .replace(/\+/g, "-")
      .replace(/\//g, "_");
    const forged = `Bearer ${head}.${forgedBody}.${sig}`;
    expect(await reasonOf(() => verifyPushToken(forged, options))).toBe("signature");
    const stranger = createFakeGmail({ clock });
    const foreign = await stranger.signGoogleToken(claims(clock));
    expect(await reasonOf(() => verifyPushToken(`Bearer ${foreign}`, options))).toBe("unknown_key");
  });

  it("CR-139 downloads Google's keys again for an unknown key id at most once a minute", async () => {
    const { gmail, options, clock } = setup();
    let downloads = 0;
    const counted: typeof fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : input.toString();
      if (url.endsWith("/oauth2/v3/certs")) downloads += 1;
      return await gmail.fetch(input, init);
    };
    const counting = { ...options, fetch: counted };
    const stranger = createFakeGmail({ clock });
    const foreign = `Bearer ${await stranger.signGoogleToken(claims(clock))}`;
    for (let tries = 0; tries < 5; tries += 1)
      expect(await reasonOf(() => verifyPushToken(foreign, counting))).toBe("unknown_key");
    expect(downloads).toBe(1);
    clock.advance(61_000);
    expect(await reasonOf(() => verifyPushToken(foreign, counting))).toBe("unknown_key");
    expect(downloads).toBe(2);
  });

  it("AC-F019-2 CL-SEC-03 refuses a token for another endpoint, issuer or account, or out of date", async () => {
    const { gmail, options, clock } = setup();
    const check = async (overrides: Record<string, unknown>) =>
      reasonOf(async () =>
        verifyPushToken(`Bearer ${await gmail.signGoogleToken(claims(clock, overrides))}`, options),
      );
    expect(await check({ aud: "https://api.example/v1/webhooks/gmail/other" })).toBe("audience");
    expect(await check({ iss: "https://evil.example" })).toBe("issuer");
    expect(await check({ email: "someone@gmail.com" })).toBe("service_account");
    expect(await check({ email_verified: false })).toBe("claims");
    expect(await check({ exp: Math.floor(clock.now() / 1000) - 1 })).toBe("expired");
    expect(await check({ iat: Math.floor(clock.now() / 1000) + 600 })).toBe("expired");
    const request = await gmail.pushNotification({ address: SAM, endpoint: ENDPOINT });
    clock.advance(2 * MS_PER_HOUR);
    expect(
      await reasonOf(() => verifyPushToken(request.headers.get("authorization"), options)),
    ).toBe("expired");
  });

  it("T-025 reads only a well-formed Pub/Sub envelope naming a mailbox", () => {
    const data = (value: unknown) => btoa(JSON.stringify(value));
    const envelope = (message: Record<string, unknown>) => ({
      message,
      subscription: "projects/p/subscriptions/s",
    });
    expect(
      parseGmailPush(
        envelope({
          data: data({ emailAddress: "Sam@Example.com", historyId: 42 }),
          message_id: "7",
        }),
      ),
    ).toEqual({
      address: "sam@example.com",
      historyId: "42",
      messageId: "7",
      subscription: "projects/p/subscriptions/s",
    });
    const code = (body: unknown) => {
      try {
        parseGmailPush(body);
      } catch (error) {
        return error instanceof AppError ? error.code : "other";
      }
      return null;
    };
    expect(code(null)).toBe("validation.invalid_input");
    expect(code(envelope({ data: data({ emailAddress: "x@example.com", historyId: 1 }) }))).toBe(
      "validation.invalid_input",
    );
    expect(code(envelope({ data: "not json", messageId: "1" }))).toBe("validation.invalid_input");
    expect(code(envelope({ data: data({ historyId: 1 }), messageId: "1" }))).toBe(
      "validation.invalid_input",
    );
  });
});
