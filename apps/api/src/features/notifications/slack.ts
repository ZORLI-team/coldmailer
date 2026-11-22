/**
 * The workspace's Slack incoming webhook (AC-F031-3): saved by a workspace
 * admin in the workspace's vault (`notifications.slack_webhook_url`), posted
 * to through the adapter registry's `slack-webhook` notifier. No webhook
 * saved means Slack is off. Slack refusing the webhook for good is recorded
 * as not sent; Slack being busy retries the event.
 */
import { adapterRegistry } from "@ce/adapters";
import { SLACK_WEBHOOK_SECRET, type Notice } from "@ce/adapters/integrations/slack";
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { z } from "zod";
import type { Vault } from "../../platform/vault/index.ts";
import type { DeliveryOutcome } from "./marks.ts";

export interface SlackChannel {
  /** Posts to the workspace's webhook; null when the workspace saved none. */
  post(workspaceId: string, notice: Notice): Promise<DeliveryOutcome | null>;
}

const reasonOf = z.object({ reason: z.string().regex(/^[a-z][a-z0-9_]*$/) });

async function webhookOf(vault: Vault, workspaceId: string): Promise<string | null> {
  try {
    return (await vault.forWorkspace(workspaceId).get(SLACK_WEBHOOK_SECRET)).reveal();
  } catch (error) {
    if (error instanceof AppError && error.code === CORE_ERRORS.notFound.code) return null;
    throw error;
  }
}

export function vaultSlack(vault: Vault, fetchImpl: typeof fetch): SlackChannel {
  return Object.freeze({
    async post(workspaceId: string, notice: Notice) {
      const destination = await webhookOf(vault, workspaceId);
      if (destination === null) return null;
      try {
        const adapter = adapterRegistry.create("notifier", "slack-webhook", {
          config: {},
          destination,
          fetch: fetchImpl,
        });
        await adapter.post(notice);
        return { sent: true, email: false, push: false, reason: null };
      } catch (error) {
        if (!(error instanceof AppError) || error.kind !== "permanent") throw error;
        const parsed = reasonOf.safeParse(error.details);
        return {
          sent: false,
          email: false,
          push: false,
          reason: parsed.success ? parsed.data.reason : "refused",
        };
      }
    },
  } satisfies SlackChannel);
}
