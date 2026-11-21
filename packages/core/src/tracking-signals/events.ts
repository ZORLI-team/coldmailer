/**
 * Machine-versus-person classification's event (F-047, built by T-059),
 * spread into `MAIL_EVENT_CATALOG` by `catalog.ts`. `tracking.classified`
 * says which label an open or click got (again, when a later click or a
 * reply changes it), why, and from which version of the signals file.
 * Automations react to it only when the label is `person` (AC-F047-2).
 * Like the `tracking.*_recorded` events it carries ids, never an address,
 * a user agent or a URL. Subject: `message:<id>`. Topic: `tracking`.
 */
import { z } from "zod";
import { defineEvent } from "../events/define.ts";
import { idSchema } from "../ids/index.ts";
import { TRACKING_LABEL_REASONS, TRACKING_LABELS } from "./labels.ts";

const label = z.enum(TRACKING_LABELS);

export const TRACKING_SIGNAL_EVENTS = Object.freeze({
  /** An open or click was labelled, or relabelled. */
  trackingClassified: defineEvent(
    "tracking.classified",
    1,
    z.strictObject({
      /** The `tracking.open_recorded` or `tracking.click_recorded` event (and row) labelled. */
      eventId: idSchema("evt"),
      messageId: idSchema("msg"),
      kind: z.enum(["open", "click"]),
      label,
      reason: z.enum(TRACKING_LABEL_REASONS),
      /** The label it had before; null the first time. */
      previous: label.nullable(),
      signalsVersion: z.number().int().positive(),
    }),
    { topic: "tracking" },
  ),
});
