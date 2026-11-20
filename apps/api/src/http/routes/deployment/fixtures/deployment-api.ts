/**
 * The deployment routes' Workers test harness (T-087): the provisioning
 * backfill's harness (first-run setup against the fake BuildBase, real
 * sign-in and guards, the webhook signing secret saved), a fake Cloudflare
 * for SaaS API in place of the tracking domains' fetch, the checks on the
 * harness's clock, and request helpers. Fake values only.
 */
import { auditLog, outboxEvents, vaultEntries } from "@ce/db";
import { env } from "cloudflare:workers";
import { afterAll, afterEach, beforeAll, expect } from "vitest";
import { createEventRuntime } from "../../../../events/runtime.ts";
import { createFakeSaas } from "../../../../features/tracking-domains/fixtures/fake-cloudflare.ts";
import { setTrackingFetch } from "../../../../features/tracking-domains/network.ts";
import { APP_ORIGIN } from "../../../fixtures/http.ts";
import { useBackfillApi } from "../../provisioning/fixtures/backfill-api.ts";
import { setDeploymentClock } from "../index.ts";

export const saas = createFakeSaas();
export const ZONE = {
  id: "zone-deploy-1",
  name: "deploy.example",
  fallbackOrigin: "track.deploy.example",
};
export const SAAS_TOKEN = "fake-saas-token-for-deployment-tests-31b7";

export interface CheckJson {
  check: string;
  status: "pass" | "fail" | "off";
  details: Record<string, string | number>;
  problem: { code: string; message: string; details: Record<string, unknown> } | null;
}

/** A request as the app sends it, from its own address. */
export function fromApp(init: RequestInit = {}): RequestInit {
  const headers = new Headers(init.headers);
  headers.set("Origin", APP_ORIGIN);
  return { ...init, headers };
}

/** The instance's vault rows, audit rows and outbox events, to show a check changed nothing. */
export async function instanceState() {
  const { db } = createEventRuntime(env);
  const instance = db.forInstance();
  const [secrets, audit, events] = await db.batch([
    instance.select(vaultEntries),
    instance.select(auditLog),
    instance.select(outboxEvents),
  ]);
  return {
    secrets: secrets.map((row) => [row.name, row.ciphertext, row.iv]),
    audit: audit.length,
    events: events.length,
  };
}

export function useDeploymentApi() {
  const api = useBackfillApi();
  const previous: { fetch?: Parameters<typeof setTrackingFetch>[0]; clock?: () => number } = {};
  beforeAll(() => {
    previous.fetch = setTrackingFetch(saas.fetch);
    previous.clock = setDeploymentClock(() => api.clock.now());
  });
  afterEach(() => {
    saas.reset();
  });
  afterAll(() => {
    if (previous.fetch !== undefined) setTrackingFetch(previous.fetch);
    if (previous.clock !== undefined) setDeploymentClock(previous.clock);
  });

  return Object.assign(api, {
    /** `POST /v1/deployment/checks/{name}` from `origin`; the answer must be 200. */
    async check(session: string, name: string, origin = APP_ORIGIN): Promise<CheckJson> {
      const response = await api.call(`/v1/deployment/checks/${name}`, session, {
        method: "POST",
        headers: { Origin: origin },
      });
      expect(response.status).toBe(200);
      const body: CheckJson = await response.json();
      return body;
    },
    /** `PUT /v1/deployment/buildbase` from the app. */
    saveBuildBase(session: string, body: Record<string, string>) {
      return api.call(
        "/v1/deployment/buildbase",
        session,
        fromApp({
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
      );
    },
  });
}
