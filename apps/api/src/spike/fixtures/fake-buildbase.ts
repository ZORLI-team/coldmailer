import { FakeClock } from "@ce/testing/clock";
import type { FakeBuildBase } from "@ce/testing/buildbase";
import { createFakeBuildBase } from "@ce/testing/buildbase";
import { seedWorkspace } from "@ce/testing/seed";
import { vi } from "vitest";
import type { SpikeEnv } from "../env.ts";

/** Not a real secret: it only signs agent tokens inside these tests. */
export const FAKE_AGENT_TOKEN_SECRET = "fake-agent-token-secret-for-tests-only";

/** Where the tests pretend the API Worker lives. */
export const API_ORIGIN = "https://api.coldmailer.test";

/**
 * A fake BuildBase with one workspace, the Worker variables that point at it,
 * and the global fetch routed to it, so the SDK's own clients (which use the
 * global fetch) reach the fake from inside workerd. Any other outbound
 * request fails the test.
 */
export function setupFakeBuildBase() {
  const clock = new FakeClock();
  const fake: FakeBuildBase = createFakeBuildBase({ clock });
  const { owner, workspace } = seedWorkspace(fake, {
    name: "Acme",
    owner: { email: "owner@example.com", name: "Olive Owner" },
  });
  const env: SpikeEnv = {
    BUILDBASE_SERVER_URL: fake.baseUrl,
    BUILDBASE_ORG_ID: fake.config.orgId,
    BUILDBASE_CLIENT_ID: fake.config.clientId,
    BUILDBASE_CLIENT_SECRET: fake.config.clientSecret,
    BUILDBASE_API_TOKEN: fake.config.apiToken,
    AGENT_TOKEN_SECRET: FAKE_AGENT_TOKEN_SECRET,
  };
  const outbound: string[] = [];
  const fakeOrigin = new URL(fake.baseUrl).origin;
  vi.stubGlobal("fetch", (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    outbound.push(url.origin);
    if (url.origin !== fakeOrigin) {
      return Promise.reject(new Error(`unexpected outbound request to ${url.origin}`));
    }
    return fake.fetch(input, init);
  });
  return { clock, fake, owner, workspace, env, outbound };
}
