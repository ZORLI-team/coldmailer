// T-025: how often a Gmail mailbox is read (D-009, AC-F019-2).
import {
  CATCHUP_SYNC_MINUTES,
  GMAIL_POLL_SECONDS,
  GMAIL_WATCH_RENEW_HOURS,
} from "@ce/core/constants";
import { describe, expect, it } from "vitest";
import { gmailSyncPlan } from "./sync-plan.ts";

describe("the Gmail sync plan", () => {
  it("AC-F019-2 polls the history every GMAIL_POLL_SECONDS by default", () => {
    expect(gmailSyncPlan({ pushTopic: null })).toEqual({
      mode: "poll",
      readEverySeconds: GMAIL_POLL_SECONDS,
      renewWatchEverySeconds: null,
    });
  });

  it("AC-F019-2 with push on, renews the watch every GMAIL_WATCH_RENEW_HOURS and still catches up", () => {
    expect(gmailSyncPlan({ pushTopic: "projects/acme-mail/topics/gmail-push" })).toEqual({
      mode: "push",
      readEverySeconds: CATCHUP_SYNC_MINUTES * 60,
      renewWatchEverySeconds: GMAIL_WATCH_RENEW_HOURS * 3600,
    });
  });
});
