/**
 * The model layer's Workers test harness, on the mailboxes harness (its
 * guards, caller, fake clock, MASTER_KEY, recording queues and provisioned
 * workspaces): the fake model server from @ce/testing behind a fake Workers
 * AI binding and a fake AI Gateway, in place of the model network, so no
 * test reaches Cloudflare or a model provider. Fake values only.
 */
import { createLogger } from "@ce/core/logger";
import { newId, type Id } from "@ce/core/ids";
import { asc, auditLog, modelSpend, modelUsage, vaultEntries } from "@ce/db";
import {
  createFakeModelServer,
  fakeGatewayFetch,
  fakeWorkersAiBinding,
  type FakeBinding,
} from "@ce/testing/models";
import { env } from "cloudflare:workers";
import { afterAll, afterEach, beforeAll } from "vitest";
import { createEventRuntime } from "../../../events/runtime.ts";
import {
  createSettings,
  type SectionValue,
  type SettingsCache,
} from "../../../platform/settings/index.ts";
import {
  clock,
  db,
  queues,
  useMailboxesApi,
  vault,
} from "../../mailboxes/fixtures/mailboxes-api.ts";
import type { ModelsContext } from "../context.ts";
import { setModelsClock } from "../http/index.ts";
import { setModelNetwork, type ModelNetwork } from "../network.ts";

export {
  call,
  clock,
  db,
  member,
  provisionedWorkspace,
  send,
  type As,
} from "../../mailboxes/fixtures/mailboxes-api.ts";

export const server = createFakeModelServer();
export const gateway = fakeGatewayFetch(server);
export const logs: string[] = [];
export const FAKE_ACCOUNT = "0123456789abcdef0123456789abcdef";

let binding: FakeBinding | null = fakeWorkersAiBinding(server);

/** Gives the Worker a Workers AI binding over the fake (the default), or (false) none. */
export function setBinding(present: boolean): FakeBinding | null {
  binding = present ? fakeWorkersAiBinding(server) : null;
  return binding;
}

const NO_CACHE: SettingsCache = Object.freeze({
  read: () => Promise.resolve(undefined),
  write: () => Promise.resolve(),
  clear: () => Promise.resolve(),
});

export function useModels(): void {
  useMailboxesApi();
  const previous: { network?: ModelNetwork; clock?: () => number } = {};
  beforeAll(() => {
    previous.network = setModelNetwork({ fetch: gateway.fetch, binding: () => binding });
    previous.clock = setModelsClock(() => clock.now());
  });
  afterEach(() => {
    server.reset();
    gateway.requests.length = 0;
    setBinding(true);
    logs.length = 0;
  });
  afterAll(() => {
    if (previous.network !== undefined) setModelNetwork(previous.network);
    if (previous.clock !== undefined) setModelsClock(previous.clock);
  });
}

/** The model layer as a queue handler or Workflow would build it, on the harness. */
export function modelsContext(elapsed: () => number = () => clock.now()): ModelsContext {
  const runtime = createEventRuntime(env, { now: () => clock.now(), producers: queues.producers });
  const logger = createLogger({
    correlationId: newId("cor"),
    sink: (_level, line) => logs.push(line),
  });
  return {
    runtime,
    vault: vault(),
    logger,
    settings: createSettings({ runtime, cache: NO_CACHE, logger }),
    network: { fetch: gateway.fetch, binding: () => binding },
    binding,
    elapsed,
  };
}

/** Saves a settings section's value for a workspace, or (null) the instance. */
export async function setSection(
  account: Id<"ws"> | null,
  section: string,
  value: SectionValue,
): Promise<void> {
  const settings = modelsContext().settings;
  const scope = account === null ? settings.forInstance() : settings.forWorkspace(account);
  const { version } = await scope.read(section);
  await scope.update(section, { value, version }, { actor: "admin", correlationId: newId("cor") });
}

/** Names the instance's AI Gateway (or none). */
export function setGateway(on: boolean): Promise<void> {
  return setSection(null, "model_gateway", {
    accountId: on ? FAKE_ACCOUNT : null,
    gatewayId: on ? "coldmailer" : null,
  });
}

/** The workspace's usage rows (oldest first), spend rows, model keys and audit entries. */
export async function modelRowsOf(workspaceId: Id<"ws">) {
  const scope = db().forWorkspace(workspaceId);
  return {
    usage: await scope.select(modelUsage, { orderBy: [asc(modelUsage.id)] }),
    spend: await scope.select(modelSpend),
    keys: (await scope.select(vaultEntries)).filter((entry) => entry.name.startsWith("models.")),
    audit: (await scope.select(auditLog, { orderBy: [asc(auditLog.seq)] })).filter((entry) =>
      entry.action.startsWith("model_profile."),
    ),
  };
}
