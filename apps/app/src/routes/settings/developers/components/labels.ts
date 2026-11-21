/** How deliveries and dates read on Settings: developers. */
import type { MessageKey } from "../../../../messages/index.ts";
import type { WebhookDelivery } from "../queries.ts";

type Tone = "positive" | "caution" | "waiting" | "critical";

export const DELIVERY_STATUS: Readonly<
  Record<WebhookDelivery["status"], { label: MessageKey; tone: Tone }>
> = {
  pending: { label: "developers.delivery.pending", tone: "waiting" },
  retrying: { label: "developers.delivery.retrying", tone: "caution" },
  delivered: { label: "developers.delivery.delivered", tone: "positive" },
  failed: { label: "developers.delivery.failed", tone: "critical" },
};

export const when = (at: number) =>
  new Date(at).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
