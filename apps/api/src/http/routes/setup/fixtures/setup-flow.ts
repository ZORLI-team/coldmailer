/**
 * Helpers shared by the setup API's tests: the answer's shape, saving
 * BuildBase's details, the first sign-in with (or without) the setup code,
 * and the setup codes the API wrote to its logs (D-024). Fake values only.
 */
import { newId } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import { createDatabase } from "@ce/db";
import { env } from "cloudflare:workers";
import { expect } from "vitest";
import { BUILDBASE_CLIENT_SECRET, setupOf } from "../../../../platform/setup/index.ts";
import { createVault } from "../../../../platform/vault/index.ts";
import type { LogLine } from "../../../fixtures/http.ts";
import type { SetupApi } from "./setup-api.ts";

/** Setup codes written to the request logs (D-024). */
export function loggedCodes(logs: LogLine[]): string[] {
  return logs.flatMap(({ line }) =>
    typeof line["setupCode"] === "string" ? [line["setupCode"]] : [],
  );
}

export interface Answer {
  setup: {
    status: string;
    buildbase: { serverUrl: string; orgId: string; clientId: string } | null;
    adminClaimed: boolean;
    tokenAccepted: boolean;
    vault: { status: string };
    access: string;
    webhookSecret: boolean;
    appOrigins: { source: string; origins: string[]; site: string | null } | null;
  };
  via: string;
}

export function setupFlow(api: SetupApi) {
  const saveWith = (token: string | undefined, user: string | null = null, overrides = {}) =>
    api.post(
      "/v1/setup/buildbase",
      {
        ...(token === undefined ? {} : { token }),
        buildbase: { ...api.credentials(), ...overrides },
      },
      user,
    );

  /** The first sign-in: the hosted page's code, the stored client secret, then the claim with `proof`. */
  async function signInFirst(
    email: string,
    proof: string | null = api.setupToken,
    origin?: string,
  ): Promise<{ userId: string; admin: boolean }> {
    const user = api.fake.addUser({ email });
    const vault = createVault({ db: createDatabase(env.DB), env: api.workerEnv });
    const secret = (await vault.forInstance().get(BUILDBASE_CLIENT_SECRET)).reveal();
    const exchange = await fetch(`${api.fake.baseUrl}/api/v1/auth/token`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        code: api.fake.issueSignInCode(user._id),
        orgId: api.fake.config.orgId,
        clientId: api.fake.config.clientId,
        clientSecret: secret,
      }),
    });
    expect(exchange.status).toBe(200);
    const setup = setupOf(
      api.workerEnv,
      createLogger({ correlationId: newId("cor"), sink: () => undefined }),
    );
    return {
      userId: user._id,
      admin: await setup.claimFirstAdmin(user._id, newId("cor"), proof ?? undefined, origin),
    };
  }
  /** The app origins saved in setup, read fresh. */
  const savedOrigins = () =>
    setupOf(
      api.workerEnv,
      createLogger({ correlationId: newId("cor"), sink: () => undefined }),
    ).savedAppOrigins();
  return { saveWith, signInFirst, savedOrigins };
}
