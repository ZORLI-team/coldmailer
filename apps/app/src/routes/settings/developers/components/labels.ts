/** How deliveries and dates read on Settings: developers. */
import { formatMoment } from "../../../../lib/format.ts";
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

export const when = formatMoment;
