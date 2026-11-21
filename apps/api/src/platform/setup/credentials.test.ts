// T-013: the BuildBase credential test (AC-F009-2) against the fake BuildBase
// and answers worded as the real server words them (checked 2026-11-16, CR-065).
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
  it("AC-F009-2 accepts details BuildBase accepts, checking the org API token on a server route", async () => {
    const checks = harness.fake.requestsTo("/api/v1/server/subscribers/").length;
    const requests = harness.fake.requestsTo("/api/v1/auth/request").length;
    await expect(credentialTest()).resolves.toBeUndefined();
    const subscriberReads = harness.fake.requestsTo("/api/v1/server/subscribers/");
    expect(subscriberReads).toHaveLength(checks + 1);
    expect(subscriberReads.at(-1)).toMatchObject({ method: "GET", orgToken: true });
    expect(harness.fake.requestsTo("/api/v1/auth/request")).toHaveLength(requests + 1);
    // CR-009: the real server has no service-session exchange for org tokens.
    expect(harness.fake.requestsTo("/api/v1/auth/service-session")).toHaveLength(0);
    expect(new Set(harness.outbound)).toEqual(new Set(["https://buildbase.test"]));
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
    const realServer =
      (answers: { request: Response; subscriber: Response }) => (input: string | URL | Request) => {
        const url = input instanceof Request ? input.url : input.toString();
        return Promise.resolve(
          url.includes("/api/v1/auth/request")
            ? answers.request.clone()
            : answers.subscriber.clone(),
        );
      };
    const accepted = Response.json({
      success: true,
      data: { redirectUrl: "https://org.auth.example/v1/login?state=x" },
    });
    const unknownAddress = Response.json(
      { success: false, code: "SUBSCRIBER_NOT_FOUND", message: "Subscriber not found" },
      { status: 404 },
    );
    const fieldsOf = async (answers: { request: Response; subscriber: Response }) =>
      codeOf(() =>
        testBuildBaseCredentials(harness.credentials(), {
          fetch: realServer(answers),
          returnUrl: RETURN_URL,
        }),
      );

    expect(await fieldsOf({ request: accepted, subscriber: unknownAddress })).toBe("no error");
    expect(
      await fieldsOf({
        request: Response.json({ success: false, message: "Invalid client id" }),
        subscriber: unknownAddress,
      }),
    ).toEqual({ code: "setup.credentials_refused", details: { fields: ["clientId"] } });
    expect(
      await fieldsOf({
        request: Response.json(
          { success: false, message: "Organization not found with id 0123456789abcdef01234567" },
          { status: 404 },
        ),
        subscriber: unknownAddress,
      }),
    ).toEqual({ code: "setup.credentials_refused", details: { fields: ["orgId"] } });
    for (const status of [401, 403])
      expect(
        await fieldsOf({
          request: accepted,
          subscriber: Response.json({ success: false, message: "Unauthorized" }, { status }),
        }),
      ).toEqual({ code: "setup.credentials_refused", details: { fields: ["apiToken"] } });
  });

  it("AC-F009-2 refuses a token of another organisation without sending it", async () => {
    const before = harness.fake.requestsTo("/api/v1/server/subscribers/").length;
    const otherOrg = `fedcba9876543210fedcba98:${"x".repeat(8)}`;
    expect(await codeOf(() => credentialTest({ apiToken: otherOrg }))).toMatchObject({
      details: { fields: ["apiToken"] },
    });
    expect(harness.fake.requestsTo("/api/v1/server/subscribers/")).toHaveLength(before);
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
            // The sign-in request is accepted; the token check gets the odd answer.
            return Promise.resolve(
              url.includes("/api/v1/auth/request")
                ? Response.json({ success: true, data: { redirectUrl: "https://x.example/" } })
                : answer(),
            );
          },
          returnUrl: RETURN_URL,
        }),
      );
      expect(failed).toMatchObject({
        code: "dependency.unavailable",
        details: { service: "buildbase", check: "api_token" },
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
          : Response.json(
              { success: false, code: "SUBSCRIBER_NOT_FOUND", message: "Subscriber not found" },
              { status: 404 },
            ),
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
});
