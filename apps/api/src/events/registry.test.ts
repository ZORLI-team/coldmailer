// T-009: the handler registry (docs/ARCHITECTURE.md, Event handlers).
import { describe, expect, it } from "vitest";
import "./fixtures/events.ts";
import { handlers } from "./handlers/index.ts";
import { createHandlerRegistry } from "./registry.ts";

const noop = () => undefined;

describe("the handler registry", () => {
  it("routes an event type to its handlers, in the order they were added", () => {
    const registry = createHandlerRegistry()
      .on("test_order.placed", { name: "orders.reserve", handle: noop })
      .on("test_order.placed", { name: "orders.notify", handle: noop })
      .on("test_order.rejected", { name: "orders.reserve", handle: noop });
    expect(registry.handlersFor("test_order.placed").map((each) => each.name)).toEqual([
      "orders.reserve",
      "orders.notify",
    ]);
    expect(registry.handlersFor("test_order.unknown")).toEqual([]);
    expect(registry.list()).toEqual([
      { type: "test_order.placed", handler: "orders.reserve" },
      { type: "test_order.placed", handler: "orders.notify" },
      { type: "test_order.rejected", handler: "orders.reserve" },
    ]);
  });

  it("CL-EVENT-01 refuses a handler for an event type that is not in the catalog", () => {
    expect(() =>
      createHandlerRegistry().on("test_order.vanished", { name: "orders.lost", handle: noop }),
    ).toThrow(expect.objectContaining({ code: "event.unregistered_type" }));
  });

  it("refuses a malformed handler name, or the same name twice for one type", () => {
    for (const name of ["Orders", "orders-notify", "", "orders."])
      expect(() => createHandlerRegistry().on("test_order.placed", { name, handle: noop })).toThrow(
        expect.objectContaining({ code: "event.invalid_handler" }),
      );
    const registry = createHandlerRegistry().on("test_order.placed", {
      name: "orders.notify",
      handle: noop,
    });
    let thrown: unknown;
    try {
      registry.on("test_order.placed", { name: "orders.notify", handle: noop });
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toMatchObject({
      code: "event.invalid_handler",
      details: { reason: "already registered for this type" },
    });
  });

  it("the Worker's registry holds what features added, one line each", () => {
    expect(handlers.list()).toEqual([
      { type: "setting.changed", handler: "settings.cache_invalidator" },
      { type: "setting.changed", handler: "tracking.retention_rescheduler" },
      { type: "setting.changed", handler: "sequences.sending_unblocked" },
      { type: "member.role_changed", handler: "ownership.member_departures" },
      { type: "member.role_changed", handler: "review.auto_approval_ended" },
      { type: "workspace.archived", handler: "mailbox_coordinator.workspace_archived" },
      { type: "workspace.archived", handler: "mailboxes.workspace_archived" },
      { type: "workspace.archived", handler: "sequences.workspace_archived" },
      { type: "workspace.archived", handler: "research.workspace_archived" },
      { type: "mail.notification_received", handler: "inbound.push_read" },
      { type: "mailbox.connected", handler: "inbound.sync_started" },
      { type: "message.sent", handler: "inbound.sent_threaded" },
      { type: "message.sent", handler: "tasks.reply_answered" },
      { type: "message.sent", handler: "tasks.nudge_scheduled" },
      { type: "message.sent", handler: "approval.reply_settled" },
      { type: "message.sent", handler: "sequences.step_settled" },
      { type: "message.sent", handler: "results.send_counted" },
      { type: "message.sent", handler: "webhooks.deliver" },
      { type: "bounce.detected", handler: "inbound.bounce_recorded" },
      { type: "bounce.detected", handler: "deliverability.problem_recorded" },
      { type: "bounce.detected", handler: "sequences.bounce_stopped" },
      { type: "bounce.detected", handler: "results.bounce_counted" },
      { type: "bounce.detected", handler: "webhooks.deliver" },
      { type: "complaint.received", handler: "deliverability.complaint_handled" },
      { type: "complaint.received", handler: "webhooks.deliver" },
      { type: "message.stored", handler: "triage.message_triaged" },
      { type: "message.stored", handler: "drafting.drafts_outdated" },
      { type: "message.stored", handler: "tasks.reply_answered" },
      { type: "message.stored", handler: "tasks.nudge_scheduled" },
      { type: "thread.matched", handler: "inbox.thread_indexed" },
      { type: "thread.matched", handler: "inbox.live_notified" },
      { type: "thread.matched", handler: "accounts.message_linked" },
      { type: "triage.completed", handler: "inbox.label_indexed" },
      { type: "triage.completed", handler: "inbox.live_notified" },
      { type: "triage.completed", handler: "drafting.reply_drafted" },
      { type: "triage.completed", handler: "tasks.reply_labelled" },
      { type: "triage.completed", handler: "notifications.reply_interested" },
      { type: "triage.completed", handler: "sequences.triage_applied" },
      { type: "triage.completed", handler: "contacts.triage_outcomes" },
      { type: "triage.completed", handler: "results.reply_counted" },
      { type: "triage.completed", handler: "tracking.reply_upgrader" },
      { type: "triage.completed", handler: "tasks.rules_run" },
      { type: "triage.completed", handler: "webhooks.deliver" },
      { type: "triage.needs_review", handler: "inbox.label_indexed" },
      { type: "triage.needs_review", handler: "inbox.live_notified" },
      { type: "triage.needs_review", handler: "tasks.reply_to_read" },
      { type: "task.finished", handler: "tasks.result_applied" },
      { type: "task.finished", handler: "tasks.research_ended" },
      { type: "task.finished", handler: "tasks.first_email_written" },
      { type: "task.finished", handler: "wins.checked" },
      { type: "task.finished", handler: "tasks.type_to_improve" },
      { type: "research.handed_over", handler: "tasks.company_to_research" },
      { type: "research.handed_over", handler: "review.research_batch" },
      { type: "task.failed", handler: "tasks.research_ended" },
      { type: "task.failed", handler: "wins.checked" },
      { type: "task.failed", handler: "tasks.type_to_improve" },
      { type: "task.cancelled", handler: "tasks.research_ended" },
      { type: "task.cancelled", handler: "wins.checked" },
      { type: "research.completed", handler: "tasks.first_emails_to_write" },
      { type: "research.completed", handler: "notifications.research_finished" },
      { type: "research.completed", handler: "accounts.introductions_linked" },
      { type: "research.completed", handler: "review.research_batch" },
      { type: "research.completed", handler: "webhooks.deliver" },
      { type: "research.started", handler: "tasks.outdated_research_work" },
      { type: "conversation.quiet", handler: "tasks.nudge_to_write" },
      { type: "draft.created", handler: "tasks.reply_answered" },
      { type: "draft.created", handler: "approval.reminders_started" },
      { type: "draft.created", handler: "notifications.draft_waiting" },
      { type: "draft.created", handler: "inbox.live_notified" },
      { type: "draft.created", handler: "webhooks.deliver" },
      { type: "contact.suppressed", handler: "tasks.contact_suppressed" },
      { type: "contact.suppressed", handler: "sequences.suppression_stopped" },
      { type: "contact.suppressed", handler: "webhooks.deliver" },
      { type: "task.late", handler: "notifications.tasks_late" },
      { type: "task.late", handler: "tasks.holding_reply" },
      { type: "tasks.unattended", handler: "notifications.tasks_unattended" },
      { type: "draft.approved", handler: "approval.reply_held" },
      { type: "draft.approved", handler: "webhooks.deliver" },
      { type: "draft.released", handler: "approval.reply_sent" },
      { type: "send.failed", handler: "approval.reply_settled" },
      { type: "send.failed", handler: "sequences.step_settled" },
      { type: "draft.approval_reminded", handler: "notifications.approval_reminded" },
      { type: "draft.approval_escalated", handler: "notifications.approval_escalated" },
      { type: "credential.revoked", handler: "notifications.mailbox_disconnected" },
      { type: "mailbox.health_changed", handler: "notifications.mailbox_signed_out" },
      { type: "mailbox.health_changed", handler: "mailboxes.health_recorded" },
      { type: "mailbox.health_changed", handler: "sequences.sending_unblocked" },
      { type: "mailbox.paused", handler: "notifications.mailbox_paused" },
      { type: "mailbox.paused", handler: "webhooks.deliver" },
      { type: "domain.failed", handler: "notifications.domain_failed" },
      { type: "provider_app.broken", handler: "notifications.provider_app_broken" },
      { type: "alert.raised", handler: "notifications.system_alert" },
      { type: "message.received", handler: "sequences.reply_held" },
      { type: "follow_up.due", handler: "notifications.follow_up_due" },
      { type: "follow_up.due", handler: "tasks.rules_run" },
      { type: "credential.removed", handler: "sequences.mailbox_removed" },
      { type: "meeting.booked", handler: "sequences.meeting_stopped" },
      { type: "meeting.booked", handler: "results.meeting_counted" },
      { type: "meeting.booked", handler: "tasks.rules_run" },
      { type: "meeting.booked", handler: "webhooks.deliver" },
      { type: "meeting.cancelled", handler: "results.meeting_uncounted" },
      { type: "meeting.cancelled", handler: "webhooks.deliver" },
      { type: "credential.connected", handler: "sequences.sending_unblocked" },
      { type: "mailbox.resumed", handler: "sequences.sending_unblocked" },
      { type: "domain.checked", handler: "sequences.sending_unblocked" },
      { type: "calibration.marked", handler: "review.proposals_from_marks" },
      { type: "angle.rejected", handler: "review.proposals_from_rejections" },
      { type: "angle.rejection_undone", handler: "review.proposals_from_rejections" },
      { type: "research.batch_requested", handler: "review.research_batch" },
      { type: "research.failed", handler: "review.research_batch" },
      { type: "angle.requested", handler: "review.new_person_first_email" },
      { type: "email_group.batch_queued", handler: "review.email_group_batch" },
      { type: "campaign.launched", handler: "campaigns.enrollments_woken" },
      { type: "campaign.launched", handler: "webhooks.deliver" },
      { type: "campaign.resumed", handler: "campaigns.enrollments_woken" },
      { type: "campaign.archived", handler: "campaigns.enrollments_stopped" },
      { type: "campaign.archived", handler: "webhooks.deliver" },
      { type: "campaign.batch_queued", handler: "campaigns.batch_continued" },
      { type: "enrollment.started", handler: "results.enrollment_recorded" },
      { type: "enrollment.started", handler: "webhooks.deliver" },
      { type: "angle.approved", handler: "results.angle_counted" },
      { type: "unsubscribe.received", handler: "results.unsubscribe_counted" },
      { type: "unsubscribe.received", handler: "webhooks.deliver" },
      { type: "tracking.open_recorded", handler: "tracking.classifier" },
      { type: "tracking.click_recorded", handler: "tracking.classifier" },
      { type: "import.requested", handler: "import.part_saver" },
      { type: "import.continued", handler: "import.part_saver" },
      { type: "import.completed", handler: "import.finisher" },
      { type: "export.requested", handler: "data_rights.write_export" },
      { type: "export.continued", handler: "data_rights.write_export" },
      { type: "company.scored", handler: "tasks.rules_run" },
      { type: "enrollment.completed", handler: "tasks.rules_run" },
      { type: "enrollment.completed", handler: "webhooks.deliver" },
      { type: "enrollment.stopped", handler: "webhooks.deliver" },
      { type: "campaign.paused", handler: "webhooks.deliver" },
      { type: "tracking.classified", handler: "webhooks.deliver" },
    ]);
  });
});
