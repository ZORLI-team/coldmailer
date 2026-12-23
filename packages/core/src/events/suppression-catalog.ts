/**
 * Suppression and unsubscribe events (F-023, built by T-029), spread into
 * `MAIL_EVENT_CATALOG` by `catalog.ts`, which is at its line limit. Payloads
 * carry the SHA-256 hash of the normalized address, never the address, and
 * ids. Subject: `suppression:<addressHash>`. The event's workspace is the one
 * the request came from; the suppression itself holds in every workspace.
 */
import { z } from "zod";
import { idSchema } from "../ids/index.ts";
import { defineEvent } from "./define.ts";

/** Lower-case hex SHA-256 of the trimmed, lower-cased address. */
const addressHash = z.string().regex(/^[0-9a-f]{64}$/);

export const SUPPRESSION_EVENTS = Object.freeze({
  /**
   * A recipient asked to stop: a one-click POST from their mail client
   * (RFC 8058, `one_click`), the confirm button of the unsubscribe page
   * (`confirm_page`), or a reply recognised as an unsubscribe (`reply`,
   * triage). `messageId` is the email the link came with, when known.
   */
  unsubscribeReceived: defineEvent(
    "unsubscribe.received",
    1,
    z.strictObject({
      addressHash,
      source: z.enum(["one_click", "confirm_page", "reply"]),
      messageId: idSchema("msg").nullable(),
    }),
    { topic: "send" },
  ),
  /**
   * The address joined the account-wide suppression list: no workspace may
   * send to it again, and every enrolment of it stops (the sequence engine).
   * Emitted once per address, when it is first suppressed. `contactId` is the
   * workspace's contact, when the caller knows it.
   */
  contactSuppressed: defineEvent(
    "contact.suppressed",
    1,
    z.strictObject({
      addressHash,
      reason: z.enum(["unsubscribed", "bounced", "deleted", "manual"]),
      contactId: idSchema("ct").nullable(),
    }),
    { topic: "send" },
  ),
  /** As version 1, with `complained`: they reported an email as spam (CR-169). */
  contactSuppressedV2: defineEvent(
    "contact.suppressed",
    2,
    z.strictObject({
      addressHash,
      reason: z.enum(["unsubscribed", "bounced", "deleted", "manual", "complained"]),
      contactId: idSchema("ct").nullable(),
    }),
    { topic: "send" },
  ),
});
