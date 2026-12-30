/**
 * The event handler registry of the API Worker (docs/ARCHITECTURE.md): each
 * feature adds one line, `.on("<event.type>", handler)`. Handlers are small,
 * idempotent and never call each other; they emit.
 */
import {
  accountLinker,
  introductionLinker,
  accountSource,
  companyDomainDirectory,
} from "../../features/accounts/index.ts";
import { angleSource } from "../../features/angles/index.ts";
import { complaintHandler, problemRecorder } from "../../features/deliverability/index.ts";
import { attributeSource } from "../../features/attributes/index.ts";
import { outreachDirectory } from "../../features/inbound/directory.ts";
import { inboundSync } from "../../features/inbound/context.ts";
import {
  bounceRecorder,
  pushReader,
  sentThreader,
  syncStarter,
} from "../../features/inbound/handlers.ts";
import {
  reminderStarter,
  replyHolder,
  replySender,
  replySettler,
} from "../../features/approval/handlers.ts";
import { draftingSources, schedulingSource, voiceSource } from "../../features/drafting/index.ts";
import {
  autoApprovalEnder,
  emailGroupWorker,
  proposalsFromMarks,
  proposalsFromRejections,
  newPersonWriter,
  researchBatchAdvancer,
} from "../../features/review/index.ts";
import {
  batchContinuer,
  enrollmentsStopper,
  enrollmentWaker,
} from "../../features/campaigns/handlers.ts";
import {
  angleCounter,
  bounceCounter,
  enrollmentRecorder,
  meetingCounter,
  meetingUncounter,
  replyCounter,
  sendCounter,
  unsubscribeCounter,
} from "../../features/results/index.ts";
import { drafter, outdater } from "../../features/drafting/handlers.ts";
import { labelIndexer, liveNotifier, threadIndexer } from "../../features/inbox/handlers.ts";
import {
  alertNotifier,
  disconnectNotifier,
  domainNotifier,
  draftNotifier,
  escalationNotifier,
  interestedNotifier,
  lateNotifier,
  unattendedNotifier,
  pauseNotifier,
  providerAppNotifier,
  reminderNotifier,
  signedOutNotifier,
  followUpNotifier,
} from "../../features/notifications/handlers.ts";
import { bounceStopper } from "../../features/sequences/bounce-stop.ts";
import {
  replyHolder as sequenceReplyHolder,
  triageApplier,
} from "../../features/sequences/handlers.ts";
import { sendingUnblocker, settledWaker } from "../../features/sequences/unblock-handlers.ts";
import {
  mailboxRemover,
  meetingStopper,
  suppressionStopper,
  workspaceArchiver,
} from "../../features/sequences/stop-handlers.ts";
import { replyUpgrader, trackingClassifier } from "../../features/tracking/classify/index.ts";
import { retentionRescheduler } from "../../features/tracking/retention-change.ts";
import { WEBHOOK_EVENT_TYPES, webhookDeliverer } from "../../features/webhooks-out/index.ts";
import { closedContactGuard, triageOutcomes } from "../../features/contacts/outcomes/index.ts";
import { enrollmentGuards } from "../../features/sequences/guards.ts";
import { importFinisher, importPartSaver } from "../../features/import/index.ts";
import { exportWriter } from "../../features/data-rights/index.ts";
import { quietNudger, quietWatcher } from "../../features/tasks/nudges/handlers.ts";
import { winChecked } from "../../features/wins/handlers.ts";
import {
  answerStarted,
  replyAnswered,
  replyLabelled,
  replyToRead,
  replyHeld,
  resultApplier,
  workEnder,
} from "../../features/tasks/replies/handlers.ts";
import {
  firstEmailsToWrite,
  firstEmailWritten,
  outdatedWorkEnder,
} from "../../features/tasks/first-emails/handlers.ts";
import { typeToImprove } from "../../features/tasks/improve/handlers.ts";
import { companyToResearch, researchTaskEnded } from "../../features/tasks/research/handlers.ts";
import { RULE_EVENTS, ruleRunner } from "../../features/tasks/rules/handlers.ts";
import { triager } from "../../features/triage/handlers.ts";
import { coordinatorArchiver } from "../../objects/mailbox-coordinator/archive.ts";
import { healthRecorder, mailboxesRetirer } from "../../features/mailboxes/index.ts";
import { catchUpSyncs } from "../../objects/mailbox-coordinator/pacing/catch-up.ts";
import { memberDepartures } from "../../platform/ownership/departures.ts";
import { settingsCacheInvalidator } from "../../platform/settings/handler.ts";
import { researchNotifier, researchStopper } from "../../workflows/research/handlers.ts";
import { researchSource } from "../../workflows/research/source.ts";
import { createHandlerRegistry } from "../registry.ts";

// The inbound sync (T-031) is what every mailbox's coordinator runs at its
// catch-up, poll and push times; this module loads wherever coordinators run.
catchUpSyncs.define(inboundSync());
// Reply drafts (written by the handlers below) read the company's research (T-048) and the
// contact's angle (T-051).
draftingSources.define("company", "research", researchSource);
draftingSources.define("angle", "angles", angleSource);
// Account memory (CR-124): mail from any address at a known company's domain opens a thread on it,
// and reply drafts read what was already said to anyone at the company.
outreachDirectory.define(companyDomainDirectory);
draftingSources.define("account", "accounts", accountSource);
// Attributes (CR-127): reply drafts read the values set on the company, the contact and the sender.
draftingSources.define("attributes", "attributes", attributeSource);
// The workspace's reply voice (CR-139): tone, banned phrases and the booking link.
draftingSources.define("voice", "reply_voice", voiceSource);
draftingSources.define("scheduling", "reply_voice", schedulingSource);

// A contact closed by a not-interested reply is never enrolled again (CR-139).
enrollmentGuards.define("closed_contacts", closedContactGuard);

export const handlers = createHandlerRegistry()
  .on("setting.changed", settingsCacheInvalidator())
  // A lowered tracking retention (CR-139) also purges the opens and clicks already stored.
  .on("setting.changed", retentionRescheduler())
  .on("member.role_changed", memberDepartures())
  // Emails are approved automatically as whoever turned it on (CR-241): off when they leave.
  .on("member.role_changed", autoApprovalEnder())
  .on("workspace.archived", coordinatorArchiver())
  .on("workspace.archived", mailboxesRetirer())
  .on("mail.notification_received", pushReader())
  .on("mailbox.connected", syncStarter())
  .on("message.sent", sentThreader())
  .on("bounce.detected", bounceRecorder())
  // Refusals, soft bounces and spam reports (CR-169): kept per domain, counted per mailbox.
  .on("bounce.detected", problemRecorder())
  .on("complaint.received", complaintHandler())
  .on("message.stored", triager())
  // Unified inbox (T-034): the thread index, counters and search, then live updates.
  .on("thread.matched", threadIndexer())
  .on("triage.completed", labelIndexer())
  .on("triage.needs_review", labelIndexer())
  .on("thread.matched", liveNotifier())
  // Account memory (CR-124): link the thread's company and people, introductions and commitments.
  .on("thread.matched", accountLinker())
  .on("triage.completed", liveNotifier())
  .on("triage.needs_review", liveNotifier())
  // Reply drafting (T-035): outdate waiting drafts on a new reply, draft once it is triaged.
  .on("message.stored", outdater())
  .on("triage.completed", drafter())
  // Replies as tasks (CR-185): ask an agent to read one, use its result, and drop what is over.
  .on("triage.needs_review", replyToRead())
  .on("task.finished", resultApplier())
  // Research as tasks (CR-185): ask an agent, then go on from its answers.
  .on("research.handed_over", companyToResearch())
  .on("task.finished", researchTaskEnded())
  .on("task.failed", researchTaskEnded())
  .on("task.cancelled", researchTaskEnded())
  // First emails as tasks (CR-185): one for each person of a company that fits, then into Review.
  .on("research.completed", firstEmailsToWrite())
  .on("task.finished", firstEmailWritten())
  .on("research.started", outdatedWorkEnder())
  // Wins (CR-255): an agent looked whether one is true.
  .on("task.finished", winChecked())
  .on("task.failed", winChecked())
  .on("task.cancelled", winChecked())
  // Task types improve from how their tasks turn out (CR-185).
  .on("task.finished", typeToImprove())
  .on("task.failed", typeToImprove())
  .on("triage.completed", replyLabelled())
  .on("message.sent", replyAnswered())
  .on("message.stored", replyAnswered())
  // Someone showed interest and went quiet after our answer (CR-196): one nudge, for approval.
  .on("message.sent", quietWatcher())
  .on("message.stored", quietWatcher())
  .on("conversation.quiet", quietNudger())
  .on("draft.created", answerStarted())
  .on("contact.suppressed", workEnder())
  .on("task.late", lateNotifier())
  .on("task.late", replyHeld())
  .on("tasks.unattended", unattendedNotifier())
  // Approval (T-036): reminders for waiting drafts, the undo hold, then the send.
  .on("draft.created", reminderStarter())
  .on("draft.approved", replyHolder())
  .on("draft.released", replySender())
  .on("message.sent", replySettler())
  .on("send.failed", replySettler())
  // Notifications (T-038): BuildBase notification events.
  .on("triage.completed", interestedNotifier())
  .on("draft.created", draftNotifier())
  .on("draft.created", liveNotifier())
  .on("draft.approval_reminded", reminderNotifier())
  .on("draft.approval_escalated", escalationNotifier())
  .on("credential.revoked", disconnectNotifier())
  .on("mailbox.health_changed", signedOutNotifier())
  .on("mailbox.paused", pauseNotifier())
  .on("domain.failed", domainNotifier())
  .on("provider_app.broken", providerAppNotifier())
  .on("alert.raised", alertNotifier())
  // Sequence engine (T-039): replies hold, triage stops or pauses, then the Workflows are woken.
  .on("message.received", sequenceReplyHolder())
  .on("triage.completed", triageApplier())
  // What triage asks of prospects (CR-139): close a contact, add a referral, schedule a follow-up.
  .on("triage.completed", triageOutcomes())
  .on("follow_up.due", followUpNotifier())
  .on("bounce.detected", bounceStopper())
  .on("contact.suppressed", suppressionStopper())
  .on("credential.removed", mailboxRemover())
  .on("workspace.archived", workspaceArchiver())
  // Booked meetings (CR-158): a booking stops the company's enrolments, and counts in results.
  .on("meeting.booked", meetingStopper())
  .on("meeting.booked", meetingCounter())
  .on("meeting.cancelled", meetingUncounter())
  // A mailbox or domain back to sending frees the enrolments it held (CR-123, FLOW-1).
  .on("credential.connected", sendingUnblocker())
  .on("mailbox.resumed", sendingUnblocker())
  .on("mailbox.health_changed", healthRecorder())
  .on("mailbox.health_changed", sendingUnblocker())
  .on("domain.checked", sendingUnblocker())
  .on("setting.changed", sendingUnblocker())
  // Research (T-048): an archived workspace's runs stop; a finished run tells who started it.
  .on("workspace.archived", researchStopper())
  .on("research.completed", researchNotifier())
  // Account memory (CR-128): a contact research found may be someone introduced by name.
  // A step whose outcome was found out later goes on from it (CR-220).
  .on("message.sent", settledWaker())
  .on("send.failed", settledWaker())
  .on("research.completed", introductionLinker())
  // Review and calibration (T-052): marks and rejections become proposed persona changes.
  .on("calibration.marked", proposalsFromMarks())
  .on("angle.rejected", proposalsFromRejections())
  .on("angle.rejection_undone", proposalsFromRejections())
  // Research beyond calibration (CR-121): a batch starts a few runs, and the next as each ends.
  .on("research.batch_requested", researchBatchAdvancer())
  .on("research.handed_over", researchBatchAdvancer())
  .on("research.completed", researchBatchAdvancer())
  .on("research.failed", researchBatchAdvancer())
  // Someone added to a company after its research (CR-175): their first email, for Review.
  .on("angle.requested", newPersonWriter())
  // First emails approved in groups (CR-185): a few at a time, each through its own approval.
  .on("email_group.batch_queued", emailGroupWorker())
  // Campaigns (T-053, T-080): launching or resuming wakes the enrolments; archiving stops them.
  .on("campaign.launched", enrollmentWaker())
  .on("campaign.resumed", enrollmentWaker())
  .on("campaign.archived", enrollmentsStopper())
  .on("campaign.batch_queued", batchContinuer())
  // Results (T-054): sends, replies, unsubscribes and approvals counted per group and day.
  .on("enrollment.started", enrollmentRecorder())
  .on("angle.approved", angleCounter())
  .on("message.sent", sendCounter())
  .on("triage.completed", replyCounter())
  .on("unsubscribe.received", unsubscribeCounter())
  .on("bounce.detected", bounceCounter())
  // Machine versus person (T-059): label each open and click; a reply upgrades earlier opens.
  .on("tracking.open_recorded", trackingClassifier())
  .on("tracking.click_recorded", trackingClassifier())
  .on("triage.completed", replyUpgrader())
  // Large imports (CR-232): a part at a time, then what is left of the file goes.
  .on("import.requested", importPartSaver())
  .on("import.continued", importPartSaver())
  .on("import.completed", importFinisher())
  // Data rights (T-065): the export job.
  .on("export.requested", exportWriter())
  .on("export.continued", exportWriter());

// Rules that add tasks (CR-185): each event that can start one.
for (const type of RULE_EVENTS) handlers.on(type, ruleRunner());

// Outgoing webhooks (T-061): each offered event type goes to the endpoints that take it.
for (const type of WEBHOOK_EVENT_TYPES) handlers.on(type, webhookDeliverer());
