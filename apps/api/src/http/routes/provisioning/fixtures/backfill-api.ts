/**
 * The provisioning backfill's Workers test harness (T-078): T-015's webhook
 * harness, the backfill on the harness's FakeClock, an organisation in the
 * fake BuildBase that starts each test with no workspaces, and helpers that
 * add workspaces, sign in an instance admin and a member, run the backfill
 * and read what a provisioned workspace stored. Fake values only.
 */
import { seedWorkspace } from "@ce/testing/seed";
import { env } from "cloudflare:workers";
import { afterAll, beforeAll, beforeEach } from "vitest";
import { createEventRuntime } from "../../../../events/runtime.ts";
import { setBackfillClock, storedWorkspace } from "../../../../platform/provisioning/index.ts";
import {
  useWebhooksApi,
  workspaceRows,
  type WebhooksApi,
} from "../../webhooks/buildbase/fixtures/webhooks-api.ts";

export const BACKFILL_PATH = "/v1/provisioning/backfill";

export const db = () => createEventRuntime(env).db;

export interface BackfillApi extends WebhooksApi {
  /** A workspace in the fake BuildBase, created before any webhook could reach us. */
  workspace(): ReturnType<typeof seedWorkspace>["workspace"];
  /** Signs in an instance admin (the first sign-in after setup) and a member. */
  sessions(): Promise<{ admin: string; member: string }>;
  /** `POST /v1/provisioning/backfill` with the session cookie (null: none). */
  backfill(session: string | null): Promise<Response>;
}

export function useBackfillApi(): BackfillApi {
  const api = useWebhooksApi();
  let previousClock: (() => number) | undefined;
  beforeAll(() => {
    previousClock = setBackfillClock(() => api.clock.now());
  });
  afterAll(() => {
    if (previousClock !== undefined) setBackfillClock(previousClock);
  });
  beforeEach(() => {
    api.fake.state.workspaces.clear();
  });

  return Object.assign(api, {
    workspace: () =>
      seedWorkspace(api.fake, {
        name: `Team ${crypto.randomUUID()}`,
        owner: { email: `owner-${crypto.randomUUID()}@example.com` },
        members: [{ email: `editor-${crypto.randomUUID()}@example.com`, role: "editor" }],
      }).workspace,
    async sessions() {
      const owner = api.fake.addUser({ email: `admin-${crypto.randomUUID()}@example.com` });
      const member = api.fake.addUser({ email: `member-${crypto.randomUUID()}@example.com` });
      return {
        admin: (await api.signIn(owner)).sessionId,
        member: (await api.signIn(member)).sessionId,
      };
    },
    backfill: (session: string | null) => api.call(BACKFILL_PATH, session, { method: "POST" }),
  });
}

/** The provisioned workspace for a BuildBase id; fails the test when there is none. */
export async function provisioned(buildBaseId: string) {
  const stored = await storedWorkspace(db(), buildBaseId);
  if (stored === null) throw new Error(`${buildBaseId} is not provisioned`);
  return stored;
}

/** Everything one provisioned workspace stored, with its ids taken out, to compare two of them. */
export async function shapeOf(buildBaseId: string) {
  const { workspaceId, record, version } = await provisioned(buildBaseId);
  const rows = await workspaceRows(workspaceId);
  return {
    record: { ...record, buildBaseWorkspaceId: "<id>" },
    version,
    settings: rows.settings.map((row) => [row.section, row.version, row.updatedBy]),
    audit: rows.audit.map((row) => [
      row.actor,
      row.action,
      row.subject === `workspace:${workspaceId}`,
    ]),
    events: rows.events.map((row) => [
      row.type,
      row.version,
      row.actor,
      row.subject === workspaceId,
      JSON.stringify(row.payload) === JSON.stringify({ workspaceId }),
    ]),
  };
}
