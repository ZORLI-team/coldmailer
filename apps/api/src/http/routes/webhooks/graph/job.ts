/**
 * The keeper as a Cron job: the Worker's bindings, the API's address
 * (`base-url.ts`), and each mailbox's access token from its coordinator
 * (T-022), which refreshes it when due.
 */
import type { Logger } from "@ce/core/logger";
import type { WorkerEnv } from "../../../../config/env.ts";
import type { EventRuntime } from "../../../../events/runtime.ts";
import {
  coordinatorFor,
  type CoordinatorBindings,
} from "../../../../objects/mailbox-coordinator/client.ts";
import { apiBaseOf } from "./base-url.ts";
import { keepGraphSubscriptions, type KeeperSummary } from "./keeper.ts";
import { graphWebhookOverrides, type MailboxRef } from "./overrides.ts";

type JobBindings = WorkerEnv & CoordinatorBindings;

async function workerBindings(): Promise<JobBindings> {
  const { env } = await import("cloudflare:workers");
  return env;
}

export async function keepGraphSubscriptionsJob(
  runtime: EventRuntime,
  logger: Logger,
): Promise<KeeperSummary> {
  const env = await workerBindings();
  const overrides = graphWebhookOverrides();
  const fromCoordinator = async ({ mailboxId }: MailboxRef) => {
    const answer = await coordinatorFor(env.MAILBOX_COORDINATOR, mailboxId).accessToken({});
    return answer.ok ? answer.accessToken : null;
  };
  return keepGraphSubscriptions(runtime, logger, {
    kv: env.CACHE,
    fetch: overrides.fetch,
    apiBase: await apiBaseOf(env, env.CACHE),
    accessToken: overrides.accessToken ?? fromCoordinator,
  });
}
