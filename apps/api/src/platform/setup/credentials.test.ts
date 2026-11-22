// T-013: the BuildBase credential test (AC-F009-2) against the fake BuildBase
// and answers worded as the real server words them (checked 2026-11-16 for
// CR-065, and again on 2026-11-21 for the secret check and the token exchange
// of CR-117).
import { AppError } from "@ce/core/errors";
import { describe, expect, it } from "vitest";
import { buildBaseCredentialsSchema, testBuildBaseCredentials } from "./credentials.ts";
import { useSetupHarness } from "./fixtures/setup.ts";

const harness = useSetupHarness();
const RETURN_URL = "https://api.example.com/";

async function codeOf(run: () => Promise<unknown>): Promise<unknown> {
  try {
    await run();
  } catch (error) {
    return error instanceof AppError ? { code: error.code, details: error.details } : error;
  }
  return "no error";
}

function credentialTest(overrides: Partial<ReturnType<typeof harness.credentials>> = {}) {
  return testBuildBaseCredentials(
    { ...harness.credentials(), ...overrides },
    { fetch: (input, init) => fetch(input, init), returnUrl: RETURN_URL },
  );
}

describe("the BuildBase credential test", () => {
  it("AC-F009-2 CR-117 accepts details BuildBase accepts, on the routes production uses", async () => {
    const exchanges = harness.fake.requestsTo("/api/v1/public/token/exchange").length;
    const requests = harness.fake.requestsTo("/api/v1/auth/request").length;
    const codeExchanges = harness.fake.requestsTo("/api/v1/auth/token").length;
    await expect(credentialTest()).resolves.toBeUndefined();
    // The org API token is swapped for a session, as background work does (CR-116).
    expect(harness.fake.requestsTo("/api/v1/public/token/exchange")).toHaveLength(exchanges + 1);
    expect(harness.fake.requestsTo("/api/v1/public/token/exchange").at(-1)).toMatchObject({
      method: "POST",
    });
    // The client secret goes through the sign-in code exchange, with a code no sign-in issued.
    expect(harness.fake.requestsTo("/api/v1/auth/token")).toHaveLength(codeExchanges + 1);
    expect(harness.fake.requestsTo("/api/v1/auth/request")).toHaveLength(requests + 1);
    // The token is never sent as a Bearer on server routes, and there is no service-session route.
    expect(harness.fake.requestsTo("/api/v1/server/")).toHaveLength(0);
    expect(harness.fake.requestsTo("/api/v1/auth/service-session")).toHaveLength(0);
    expect(new Set(harness.outbound)).toEqual(new Set(["https://buildbase.test"]));
  });

  it("AC-F009-2 CR-117 names a wrong client secret before anything is saved", async () => {
    const refused = await codeOf(() => credentialTest({ clientSecret: "not-the-client-secret" }));
    expect(refused).toEqual({
      code: "setup.credentials_refused",
      details: { fields: ["clientSecret"] },
    });
    expect(JSON.stringify(refused)).not.toContain("not-the-client-secret");
    // Both secrets wrong: both named.
    expect(
      await codeOf(() =>
        credentialTest({
          clientSecret: "not-the-client-secret",
          apiToken: `${harness.fake.config.orgId}:not-the-secret`,
        }),
      ),
    ).toEqual({
      code: "setup.credentials_refused",
      details: { fields: ["apiToken", "clientSecret"] },
    });
  });

  it("AC-F009-2 names the fields BuildBase refused, never their values", async () => {
    const wrongToken = `${harness.fake.config.orgId}:not-the-secret`;
    const refused = await codeOf(() => credentialTest({ apiToken: wrongToken }));
    expect(refused).toEqual({
      code: "setup.credentials_refused",
      details: { fields: ["apiToken"] },
    });
    expect(JSON.stringify(refused)).not.toContain("not-the-secret");

    // BuildBase answers a wrong client id with 200 and success false.
    expect(await codeOf(() => credentialTest({ clientId: "someone-else" }))).toEqual({
      code: "setup.credentials_refused",
      details: { fields: ["clientId"] },
    });
    // An unknown organisation is a 404; its token cannot belong to the org either.
    const otherOrg = "fedcba9876543210fedcba98";
    expect(
      await codeOf(() => credentialTest({ orgId: otherOrg, apiToken: `${otherOrg}:fake-secret` })),
    ).toEqual({ code: "setup.credentials_refused", details: { fields: ["apiToken", "orgId"] } });
  });

  it("AC-F009-2 reads BuildBase's refusals as the real server words them, never as 503", async () => {
    interface Answers {
      request: Response;
      code: Response;
      exchange: Response;
    }
    const realServer = (answers: Answers) => (input: string | URL | Request) => {
      const url = input instanceof Request ? input.url : input.toString();
      if (url.includes("/api/v1/auth/request")) return Promise.resolve(answers.request.clone());
      if (url.includes("/api/v1/auth/token")) return Promise.resolve(answers.code.clone());
      return Promise.resolve(answers.exchange.clone());
    };
    const accepted = Response.json({
      success: true,
      data: { redirectUrl: "https://org.auth.example/v1/login?state=x" },
    });
    // The real server checks the client, then the secret, then the code (checked
    // 2026-11-21): with the right secret, the probe code is what it refuses.
    const codeRefused = Response.json(
      { success: false, message: "Invalid authorization code" },
      { status: 400 },
    );
    const exchanged = Response.json({
      sessionId: "session-of-the-token",
      expiresIn: 86_400,
      userId: "000000000000000000000001",
      orgId: harness.fake.config.orgId,
    });
    const right: Answers = { request: accepted, code: codeRefused, exchange: exchanged };
    const fieldsOf = async (answers: Partial<Answers>) =>
      codeOf(() =>
        testBuildBaseCredentials(harness.credentials(), {
          fetch: realServer({ ...right, ...answers }),
          returnUrl: RETURN_URL,
        }),
      );

    expect(await fieldsOf({})).toBe("no error");
    expect(
      await fieldsOf({
        request: Response.json({ success: false, message: "Invalid client id" }),
        code: Response.json({ success: false, message: "Invalid client id" }, { status: 400 }),
      }),
    ).toEqual({ code: "setup.credentials_refused", details: { fields: ["clientId"] } });
    expect(
      await fieldsOf({
        request: Response.json(
          { success: false, message: "Organization not found with id 0123456789abcdef01234567" },
          { status: 404 },
        ),
        code: Response.json(
          { success: false, message: "Organization not found with id 0123456789abcdef01234567" },
          { status: 404 },
        ),
      }),
    ).toEqual({ code: "setup.credentials_refused", details: { fields: ["orgId"] } });
    // As the real server answers a wrong secret (checked 2026-11-21).
    expect(
      await fieldsOf({
        code: Response.json({ success: false, message: "Invalid client secret" }, { status: 400 }),
      }),
    ).toEqual({ code: "setup.credentials_refused", details: { fields: ["clientSecret"] } });
    // As the real exchange answers a token it does not know (checked 2026-11-21).
    for (const status of [401, 403])
      expect(
        await fieldsOf({
          exchange: Response.json(
            { success: false, code: "invalid_token", message: "Invalid or inactive API token." },
            { status },
          ),
        }),
      ).toEqual({ code: "setup.credentials_refused", details: { fields: ["apiToken"] } });
  });

  it("AC-F009-2 refuses a token of another organisation without sending it", async () => {
    const before = harness.fake.requestsTo("/api/v1/public/token/exchange").length;
    const otherOrg = `fedcba9876543210fedcba98:${"x".repeat(8)}`;
    expect(await codeOf(() => credentialTest({ apiToken: otherOrg }))).toMatchObject({
      details: { fields: ["apiToken"] },
    });
    expect(harness.fake.requestsTo("/api/v1/public/token/exchange")).toHaveLength(before);
  });

  it("AC-F009-2 answers 503 only when BuildBase cannot be reached, fails or answers what it cannot read", async () => {
    const down = await codeOf(() =>
      testBuildBaseCredentials(harness.credentials(), {
        fetch: () => Promise.reject(new Error("connection refused")),
        returnUrl: RETURN_URL,
      }),
    );
    expect(down).toMatchObject({
      code: "dependency.unavailable",
      details: { service: "buildbase" },
    });
    const missing = await codeOf(() =>
      testBuildBaseCredentials(harness.credentials(), {
        fetch: () => Promise.resolve(new Response("not here", { status: 404 })),
        returnUrl: RETURN_URL,
      }),
    );
    expect(missing).toMatchObject({ code: "dependency.unavailable", details: { status: 404 } });
    for (const answer of [
      () => Response.json({ success: false, message: "Server error" }, { status: 502 }),
      () => new Response("<html>gateway</html>", { status: 404 }),
      () => Response.json({ success: false, message: "Not found" }, { status: 404 }),
    ]) {
      const failed = await codeOf(() =>
        testBuildBaseCredentials(harness.credentials(), {
          fetch: (input) => {
            const url = input instanceof Request ? input.url : input.toString();
            // The sign-in request and the secret are accepted; the token exchange gets the odd answer.
            if (url.includes("/api/v1/auth/request"))
              return Promise.resolve(
                Response.json({ success: true, data: { redirectUrl: "https://x.example/" } }),
              );
            if (url.includes("/api/v1/auth/token"))
              return Promise.resolve(
                Response.json({ success: false, message: "Invalid code" }, { status: 400 }),
              );
            return Promise.resolve(answer());
          },
          returnUrl: RETURN_URL,
        }),
      );
      expect(failed).toMatchObject({
        code: "dependency.unavailable",
        details: { service: "buildbase", check: "token_exchange" },
      });
    }
    // The same odd answers to the secret check: never read as a refused secret.
    for (const answer of [
      () => Response.json({ success: false, message: "Server error" }, { status: 502 }),
      () => new Response("<html>gateway</html>", { status: 404 }),
      () => Response.json({ success: false, message: "Not found" }, { status: 404 }),
      () => new Response("Unauthorized", { status: 401 }),
    ]) {
      const failed = await codeOf(() =>
        testBuildBaseCredentials(harness.credentials(), {
          fetch: (input, init) => {
            const url = input instanceof Request ? input.url : input.toString();
            return url.includes("/api/v1/auth/token")
              ? Promise.resolve(answer())
              : fetch(input, init);
          },
          returnUrl: RETURN_URL,
        }),
      );
      expect(failed).toMatchObject({
        code: "dependency.unavailable",
        details: { service: "buildbase", check: "client_secret" },
      });
    }
  });

  it("AC-F009-2 takes only an https BuildBase URL (http only for a local host)", () => {
    const base = harness.credentials();
    expect(
      buildBaseCredentialsSchema.safeParse({ ...base, serverUrl: "http://buildbase.example" })
        .success,
    ).toBe(false);
    expect(
      buildBaseCredentialsSchema.parse({ ...base, serverUrl: "http://localhost:8790/" }).serverUrl,
    ).toBe("http://localhost:8790");
    expect(buildBaseCredentialsSchema.safeParse({ ...base, extra: 1 }).success).toBe(false);
  });
});

describe("the sign-in return address (CR-066)", () => {
  it("AC-F009-2 names an unregistered return address instead of blaming the ids", async () => {
    // The real server answers 200 `success: false` "Invalid redirect url" when
    // the address is not registered on the auth client (checked 2026-11-16).
    const answers = (input: string | URL | Request): Promise<Response> => {
      const url = input instanceof Request ? input.url : input.toString();
      return Promise.resolve(
        url.includes("/api/v1/auth/request")
          ? Response.json({ success: false, message: "Invalid redirect url" })
          : Response.json({ success: false, message: "Invalid code" }, { status: 400 }),
      );
    };
    const result = await codeOf(() =>
      testBuildBaseCredentials(harness.credentials(), {
        fetch: answers,
        returnUrl: "https://app.example.com/sign-in",
      }),
    );
    expect(result).toEqual({
      code: "setup.return_url_refused",
      details: { returnUrl: "https://app.example.com/sign-in" },
    });
  });

  it("AC-F009-2 CR-117 says in plain words which redirect URL to add, and where", async () => {
    const refusal = await testBuildBaseCredentials(harness.credentials(), {
      fetch: (input) => {
        const url = input instanceof Request ? input.url : input.toString();
        return Promise.resolve(
          url.includes("/api/v1/auth/request")
            ? Response.json({ success: false, message: "Invalid redirect url" })
            : Response.json({ success: false, message: "Invalid code" }, { status: 400 }),
        );
      },
      returnUrl: "https://app.example.com/sign-in",
    }).catch((error: unknown) => error);
    expect(refusal).toBeInstanceOf(AppError);
    expect((refusal as AppError).message).toBe(
      "BuildBase does not accept the redirect URL https://app.example.com/sign-in yet. In the BuildBase console, add https://app.example.com/sign-in to the redirect URLs of this app's web auth client (the Connect BuildBase step shows it with a Copy button), then press Test and save again.",
    );
    expect((refusal as AppError).message).not.toContain("details");
  });
});
