/** Shared helpers for the HTTP layer's Workers tests. Fake values only. */
import type { LogLevel } from "@ce/core/logger";
import type { RuntimeConfigVariables } from "../../config/index.ts";
import { createApp, type CreateAppOptions } from "../app.ts";
import { setSetupCheck } from "../routes/setup/gate.ts";
import type { Api } from "../types.ts";

export const API_ORIGIN = "https://api.example.com";
export const APP_ORIGIN = "https://app.example.com";

/** A complete, valid runtime config as Worker variables. */
export const CONFIGURED: RuntimeConfigVariables = Object.freeze({
  API_BASE_URL: API_ORIGIN,
  APP_ORIGINS: `${APP_ORIGIN}, https://console.example.com`,
  BUILDBASE_ORG_ID: "0123456789abcdef01234567",
  BUILDBASE_CLIENT_ID: "client_test_public",
});

/** Secrets a deployment holds, by their real names; their fake values must never be served. */
export const FAKE_SECRETS = Object.freeze({
  BUILDBASE_CLIENT_SECRET: "fake-client-secret-value",
  BUILDBASE_API_TOKEN: "0123456789abcdef01234567:fake-api-token-value",
  AGENT_TOKEN_SECRET: "fake-agent-token-secret",
  MASTER_KEY: "fake-master-key-value",
  SETUP_TOKEN: "fake-setup-token-value",
});

export interface LogLine {
  level: LogLevel;
  line: Record<string, unknown>;
}

export interface TestAppOptions extends Omit<CreateAppOptions, "logSink"> {
  /**
   * `complete` (the default): the app of an instance that finished first-run
   * setup, so tests of other features never meet the setup gate (T-013).
   * `stored`: the gate reads the real setup state from D1.
   */
  setup?: "complete" | "stored";
}

/** An app whose log lines are captured instead of written to the console. */
export function testApp(options: TestAppOptions = {}): {
  app: Api;
  logs: LogLine[];
} {
  const { setup = "complete", ...appOptions } = options;
  const logs: LogLine[] = [];
  const app = createApp({
    ...appOptions,
    logSink: (level, line) => {
      logs.push({ level, line: JSON.parse(line) as Record<string, unknown> });
    },
  });
  if (setup === "complete") setSetupCheck(app, () => Promise.resolve(true));
  return { app, logs };
}

export function get(
  app: Api,
  path: string,
  headers: Record<string, string> = {},
  env: object = CONFIGURED,
) {
  return app.request(`${API_ORIGIN}${path}`, { headers }, env);
}

export interface ErrorJson {
  error: {
    code: string;
    kind: string;
    message: string;
    details: Record<string, unknown>;
    correlationId: string;
  };
}

export async function errorOf(response: Response): Promise<ErrorJson["error"]> {
  return (await response.json<ErrorJson>()).error;
}
