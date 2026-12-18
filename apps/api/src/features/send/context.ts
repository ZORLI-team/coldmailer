/**
 * The send interface's context from the Worker's bindings, for callers in a
 * request, a queue handler or a Workflow. The unsubscribe links' origin is
 * the caller's to give: in a request, its origin (or the API_BASE_URL
 * override); outside one, the origin the caller was started with.
 */
import { newId } from "@ce/core/ids";
import type { WorkerBindings } from "../../config/env.ts";
import { createEventRuntime, loggerFor, type EventRuntimeOverrides } from "../../events/runtime.ts";
import type { CoordinatorBindings } from "../../objects/mailbox-coordinator/index.ts";
import { createVault } from "../../platform/vault/index.ts";
import { parseAllowlist } from "./allowlist.ts";
import type { SendContext } from "./send.ts";

export type SendBindings = WorkerBindings &
  CoordinatorBindings & { MASTER_KEY?: string; SEND_RECIPIENT_ALLOWLIST?: string };

export function sendContextFor(
  env: SendBindings,
  options: { baseUrl: string; correlationId?: string; runtime?: EventRuntimeOverrides },
): SendContext {
  const runtime = createEventRuntime(env, options.runtime);
  return {
    runtime,
    logger: loggerFor(runtime, options.correlationId ?? newId("cor"), { feature: "send" }),
    vault: createVault({ db: runtime.db, env: { MASTER_KEY: env.MASTER_KEY }, now: runtime.now }),
    blobs: env.BLOBS,
    coordinators: env.MAILBOX_COORDINATOR,
    masterKey: env.MASTER_KEY,
    baseUrl: options.baseUrl,
    recipientAllowlist: parseAllowlist(env.SEND_RECIPIENT_ALLOWLIST),
  };
}
