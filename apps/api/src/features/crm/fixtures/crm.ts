/**
 * The CRM Workers test harness, on the mailboxes harness (its guards that
 * record the permissions checked and refuse on request, its fake clock,
 * vault and provisioned workspaces): a fake HubSpot in place of the CRM
 * `fetch`, a company and contact as an import adds them, `triage.completed`
 * events and the sync handler run as the queue would. Every address is on a
 * reserved `.example` domain and the token is made up; nothing reaches
 * HubSpot.
 */
import { createFakeHubSpot, type FakeHubSpot } from "@ce/adapters/integrations/hubspot/fixtures";
import { createEvent, getEvent, type EventEnvelope } from "@ce/core/events";
import { newId, type Id } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import { companies, contacts } from "@ce/db";
import { env } from "cloudflare:workers";
import { afterAll, beforeAll, beforeEach, expect } from "vitest";
import { runHandler } from "../../../events/run-handler.ts";
import { createEventRuntime } from "../../../events/runtime.ts";
import { createSettings, type SettingsCache } from "../../../platform/settings/index.ts";
import { clock, db, queues, send, vault, type As } from "../../mailboxes/fixtures/mailboxes-api.ts";
import type { CrmAccounts } from "../account.ts";
import { setCrmFetch } from "../network.ts";
import { crmSyncer } from "../sync.ts";

export {
  checked,
  db,
  member,
  provisionedWorkspace,
  send,
  useMailboxesApi,
  type As,
} from "../../mailboxes/fixtures/mailboxes-api.ts";

export const quiet = createLogger({ correlationId: newId("cor"), sink: () => undefined });

/** A fake HubSpot in place of the CRM fetch, fresh for each test. */
export function useFakeHubSpot(): { readonly current: FakeHubSpot } {
  const holder: { current: FakeHubSpot } = { current: createFakeHubSpot() };
  let previous: typeof fetch | null = null;
  beforeAll(() => {
    previous = setCrmFetch((input, init) => holder.current.fetch(input, init));
  });
  beforeEach(() => {
    holder.current = createFakeHubSpot();
  });
  afterAll(() => {
    if (previous !== null) setCrmFetch(previous);
  });
  return holder;
}

/** Writes the workspace's `crm` section through the settings API. */
export async function setCrm(as: As, value: Record<string, unknown>) {
  const current = await send("GET", "/v1/settings/crm", as);
  const { version } = (await current.json<{ setting: { version: number } }>()).setting;
  const response = await send("PUT", "/v1/settings/crm", as, { value, version });
  expect(response.status, await response.clone().text()).toBe(200);
}

export const HUBSPOT_DEFAULTS = { pipeline: "default", dealStage: "appointmentscheduled" };

/** A company and one of its people, as an import adds them. */
export async function prospect(
  workspaceId: Id<"ws">,
  {
    email = "dana@acme.example",
    domain = "acme.example",
  }: { email?: string | null; domain?: string } = {},
) {
  const companyId = newId("co");
  const contactId = newId("ct");
  const data = db();
  const workspace = data.forWorkspace(workspaceId);
  await data.batch([
    workspace.insert(companies, {
      id: companyId,
      name: "Acme",
      domain,
      employees: null,
      industry: null,
      location: null,
      status: "new",
      source: "csv",
      importId: null,
      addedBy: "test",
    }),
    workspace.insert(contacts, {
      id: contactId,
      companyId,
      email,
      name: "Dana Lee",
      firstName: "Dana",
      title: "Head of Finance",
      timeZone: null,
      status: "new",
      importId: null,
      addedBy: "test",
    }),
  ]);
  return { companyId, contactId };
}

/** A `triage.completed` event of the workspace, as the queue would carry it. */
export function triaged(
  workspaceId: Id<"ws">,
  ids: { contactId: Id<"ct"> | null; companyId: Id<"co"> | null },
  intent = "interested",
): EventEnvelope {
  return createEvent(
    getEvent("triage.completed", 1),
    {
      workspaceId,
      subject: "message:test",
      actor: "system",
      correlationId: newId("cor"),
      causationId: null,
      payload: {
        messageId: newId("msg"),
        threadId: newId("thr"),
        mailboxId: newId("mbx"),
        ...ids,
        intent,
        confidence: 0.95,
        source: "model",
        actions: [],
        reply: "none",
        resumeOn: null,
        followUpOn: null,
      },
    },
    { now: () => clock.now() },
  );
}

/** Reads settings straight from D1. */
const UNCACHED: SettingsCache = Object.freeze({
  read: () => Promise.resolve(undefined),
  write: () => Promise.resolve(),
  clear: () => Promise.resolve(),
});

/** Runs the sync handler for `event`, as the queue would, on the harness's database, clock and vault. */
export async function synced(event: EventEnvelope, attempts = 1) {
  const runtime = createEventRuntime(env, { now: () => clock.now(), producers: queues.producers });
  const settings = createSettings({ runtime, cache: UNCACHED, logger: quiet });
  const accounts: CrmAccounts = (workspaceId) => ({
    settings: settings.forWorkspace(workspaceId),
    vault: vault().forWorkspace(workspaceId),
  });
  return await runHandler(
    runtime,
    event,
    crmSyncer(() => Promise.resolve(accounts)),
    attempts,
    quiet,
  );
}
