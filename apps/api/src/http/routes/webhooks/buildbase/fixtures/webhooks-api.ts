/**
 * The BuildBase webhooks' Workers test harness: T-014's sign-in harness
 * (first-run setup against the fake BuildBase, the real guards), with the
 * D1-backed workspace directory installed instead of its in-memory one,
 * provisioning on the harness's FakeClock, the fake's signing secret saved
 * in the instance vault, and helpers that deliver signed webhooks and read
 * what a workspace stored. Fake values only.
 */
import { newId, type Id } from "@ce/core/ids";
import { asc, auditLog, outboxEvents, processedEvents, settings } from "@ce/db";
import { deliverWebhook, signWebhook, type SignedWebhook } from "@ce/testing/buildbase";
import { unixSeconds } from "@ce/testing/clock";
import { env } from "cloudflare:workers";
import { afterAll, beforeAll, beforeEach } from "vitest";
import { createEventRuntime } from "../../../../../events/runtime.ts";
import {
  setWorkspaceDirectory,
  type WorkspaceDirectory,
} from "../../../../../platform/buildbase/index.ts";
import {
  provisionedWorkspaces,
  saveWebhookSecret,
  setProvisioningClock,
  WEBHOOK_HANDLER,
} from "../../../../../platform/provisioning/index.ts";
import { API_ORIGIN } from "../../../../fixtures/http.ts";
import { useAuthApi, type AuthApi } from "../../../auth/fixtures/auth-api.ts";

export const WEBHOOK_PATH = "/v1/webhooks/buildbase";

export interface WebhooksApi extends AuthApi {
  /** Signs a delivery as BuildBase does, with the fake's secret and clock. */
  sign(
    event: string,
    data: unknown,
    options?: { id?: string; secret?: string },
  ): Promise<SignedWebhook>;
  /** Sends a signed (or hand-made) delivery to `POST /v1/webhooks/buildbase`. */
  deliver(signed: SignedWebhook): Promise<Response>;
  /** Signs and sends. */
  send(event: string, data: unknown): Promise<Response>;
}

export function useWebhooksApi(): WebhooksApi {
  const api = useAuthApi();
  let previous: { clock?: () => number; directory?: WorkspaceDirectory } = {};

  beforeAll(() => {
    previous = {
      clock: setProvisioningClock(() => api.clock.now()),
      directory: setWorkspaceDirectory(provisionedWorkspaces),
    };
  });
  afterAll(() => {
    if (previous.clock !== undefined) setProvisioningClock(previous.clock);
    if (previous.directory !== undefined) setWorkspaceDirectory(previous.directory);
  });
  beforeEach(async () => {
    await saveWebhookSecret(api.workerEnv, api.fake.config.webhookSecret, {
      actor: "test",
      correlationId: newId("cor"),
    });
  });

  const sign: WebhooksApi["sign"] = (event, data, options = {}) =>
    signWebhook({
      secret: options.secret ?? api.fake.config.webhookSecret,
      event,
      data,
      id: options.id ?? `evt_${crypto.randomUUID()}`,
      timestamp: unixSeconds(api.clock),
    });
  const deliver: WebhooksApi["deliver"] = (signed) =>
    deliverWebhook(
      (request) => api.app.request(request, undefined, api.workerEnv),
      signed,
      `${API_ORIGIN}${WEBHOOK_PATH}`,
    );

  return Object.assign(api, {
    sign,
    deliver,
    send: async (event: string, data: unknown) => deliver(await sign(event, data)),
  });
}

const runtime = () => createEventRuntime(env);

/** Everything a workspace stored: settings rows, audit rows and outbox events, oldest first. */
export async function workspaceRows(workspaceId: Id<"ws">) {
  const { db } = runtime();
  const workspace = db.forWorkspace(workspaceId);
  const [rows, audit, events] = await db.batch([
    workspace.select(settings),
    workspace.select(auditLog, { orderBy: [asc(auditLog.seq)] }),
    workspace.select(outboxEvents, { orderBy: [asc(outboxEvents.createdAt)] }),
  ]);
  return { settings: rows, audit, events };
}

/** The instance's settings rows (setup and the workspace directory) and delivery marks. */
export async function instanceRows() {
  const { db } = runtime();
  const instance = db.forInstance();
  const [rows, marks, events] = await db.batch([
    instance.select(settings),
    instance.select(processedEvents),
    instance.select(outboxEvents),
  ]);
  return {
    directory: rows.filter((row) => row.section.startsWith("workspace_directory:")),
    marks: marks.filter((mark) => mark.handler === WEBHOOK_HANDLER),
    events,
  };
}
