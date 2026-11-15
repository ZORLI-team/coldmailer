/** Shared helpers for the HTTP layer's Workers tests. Fake values only. */
import type { LogLevel } from "@ce/core/logger";
import type { WorkerVariables } from "../../config/index.ts";
import { createApp, type CreateAppOptions } from "../app.ts";
import type { Api } from "../types.ts";

export const API_ORIGIN = "https://api.example.com";
export const APP_ORIGIN = "https://app.example.com";

/** A complete, valid runtime config as Worker variables. */
export const CONFIGURED: Required<WorkerVariables> = Object.freeze({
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

/** An app whose log lines are captured instead of written to the console. */
export function testApp(options: Omit<CreateAppOptions, "logSink"> = {}): {
  app: Api;
  logs: LogLine[];
} {
  const logs: LogLine[] = [];
  const app = createApp({
    ...options,
    logSink: (level, line) => {
      logs.push({ level, line: JSON.parse(line) as Record<string, unknown> });
    },
  });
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
