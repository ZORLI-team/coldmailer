/**
 * Hosted mode on the running Worker: the mode from the instance's `billing`
 * section (read through the settings cache), BuildBase's billing routes
 * with the service credential from setup, and a workspace's BuildBase id
 * from its provisioning record. The Worker's bindings come from
 * `cloudflare:workers`, so research, drafting, the persona agent, the MCP
 * tools, mailboxes and tracking reach billing the same way. The runtime
 * modules are loaded on first use: they import the event runtime, which
 * imports the handler registry, which imports drafting.
 *
 * Tests replace any part with `setBillingOverrides` (a mode, a BuildBase
 * over the fake, the id lookup, the clock).
 */
import type { Id } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import type { WorkerBindings } from "../../config/env.ts";
import type { BuildBaseBilling } from "../buildbase/index.ts";
import { createBilling, type Billing } from "./billing.ts";
import { billingSection, type BillingMode } from "./mode.ts";

export interface BillingOverrides {
  readonly mode?: BillingMode;
  readonly buildBase?: BuildBaseBilling;
  readonly buildBaseIdOf?: (workspaceId: Id<"ws">) => Promise<string | null>;
  readonly now?: () => number;
}

let overrides: BillingOverrides = {};

/** Replaces the overrides; answers the previous ones, to restore after the tests. */
export function setBillingOverrides(next: BillingOverrides): BillingOverrides {
  const previous = overrides;
  overrides = next;
  return previous;
}

async function workerEnv(): Promise<WorkerBindings> {
  const { env } = await import("cloudflare:workers");
  return env;
}

const quietLogger = () => createLogger({ correlationId: "billing", sink: () => undefined });

async function modeOn(env: WorkerBindings, now: () => number): Promise<BillingMode> {
  const [{ createEventRuntime }, { createSettings, kvSettingsCache }] = await Promise.all([
    import("../../events/runtime.ts"),
    import("../settings/index.ts"),
  ]);
  const settings = createSettings({
    runtime: createEventRuntime(env, { now }),
    cache: kvSettingsCache(env.CACHE, now),
    logger: quietLogger(),
  });
  return (await settings.forInstance().value(billingSection)).mode;
}

async function buildBaseOn(env: WorkerBindings): Promise<BuildBaseBilling> {
  const [{ buildBaseOf, createBuildBaseBilling }, { correlatedFetch }] = await Promise.all([
    import("../buildbase/index.ts"),
    import("../../observability/index.ts"),
  ]);
  const logger = quietLogger();
  const send = correlatedFetch(logger.correlationId);
  const facade = buildBaseOf(env, logger, send);
  const server = await facade.server();
  return createBuildBaseBilling({
    serverUrl: server.serverUrl,
    service: () => facade.serviceSession(),
    fetch: send,
  });
}

async function buildBaseIdOn(env: WorkerBindings, workspaceId: Id<"ws">): Promise<string | null> {
  const [{ createEventRuntime }, { workspaceRecord }] = await Promise.all([
    import("../../events/runtime.ts"),
    import("../provisioning/records.ts"),
  ]);
  const stored = await workspaceRecord(createEventRuntime(env).db, workspaceId);
  return stored?.record.buildBaseWorkspaceId ?? null;
}

/** Billing for one unit of work, on the Worker's bindings and the tests' overrides. */
export function workerBilling(): Billing {
  const current = overrides;
  const now = current.now ?? Date.now;
  let buildBase: Promise<BuildBaseBilling> | undefined;
  return createBilling({
    now,
    mode: async () => current.mode ?? (await modeOn(await workerEnv(), now)),
    buildBase: () =>
      (buildBase ??=
        current.buildBase === undefined
          ? workerEnv().then(buildBaseOn)
          : Promise.resolve(current.buildBase)),
    buildBaseIdOf: async (workspaceId) =>
      current.buildBaseIdOf === undefined
        ? await buildBaseIdOn(await workerEnv(), workspaceId)
        : await current.buildBaseIdOf(workspaceId),
  });
}
