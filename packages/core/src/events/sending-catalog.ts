/**
 * Sending domain events (F-022, built by T-028) and `mailbox.paused`
 * (F-021, version 2 by CR-168; subject `mailbox:<id>`), spread into
 * `MAIL_EVENT_CATALOG` by `catalog.ts`, which is at its line limit. Payloads
 * carry ids and record names only. Subject: `domain:<id>`.
 */
import { z } from "zod";
import { idSchema } from "../ids/index.ts";
import { defineEvent } from "./define.ts";

const dnsRecord = z.enum(["mx", "spf", "dkim", "dmarc"]);

export const SENDING_EVENTS = Object.freeze({
  /** Sends from the mailbox are paused (Reconnect needed; the bounce pause is T-027's). */
  mailboxPaused: defineEvent(
    "mailbox.paused",
    1,
    z.strictObject({
      mailboxId: idSchema("mbx"),
      reason: z.enum(["reconnect_needed", "bounce_rate"]),
    }),
    { topic: "mail" },
  ),
  /**
   * Sends from the mailbox are paused, and why: it needs reconnecting; the
   * share of its sends that bounced, were refused or drew complaints passed
   * its limit; or a person paused it (`manual`).
   */
  mailboxPausedV2: defineEvent(
    "mailbox.paused",
    2,
    z.strictObject({
      mailboxId: idSchema("mbx"),
      reason: z.enum([
        "reconnect_needed",
        "bounce_rate",
        "manual",
        "refusal_rate",
        "complaint_rate",
      ]),
    }),
    { topic: "mail" },
  ),
  /**
   * A sending domain's MX, SPF, DKIM and DMARC records were checked over
   * DNS-over-HTTPS: when it was added, on demand, by the daily recheck or
   * after records were written for it. `status` is `passing` when all four
   * pass, `failing` when one is missing or invalid, and `inconclusive` when a
   * lookup failed and nothing failed outright (the domain keeps its status).
   * `failed` names the records that did not pass.
   */
  domainChecked: defineEvent(
    "domain.checked",
    1,
    z.strictObject({
      domainId: idSchema("dom"),
      status: z.enum(["passing", "failing", "inconclusive"]),
      trigger: z.enum(["added", "on_demand", "daily", "records_written"]),
      failed: z.array(dnsRecord),
    }),
    { topic: "send" },
  ),
  /**
   * A sending domain started failing its checks (it was passing, or had not
   * passed yet): its mailboxes may not send until it passes again, and their
   * owners are told (`mailboxIds`, at most MAILBOXES_MAX).
   */
  domainFailed: defineEvent(
    "domain.failed",
    1,
    z.strictObject({
      domainId: idSchema("dom"),
      failed: z.array(dnsRecord).min(1),
      mailboxIds: z.array(idSchema("mbx")),
    }),
    { topic: "send" },
  ),
});
