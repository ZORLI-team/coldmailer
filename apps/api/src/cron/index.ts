/**
 * Cron Triggers (docs/ARCHITECTURE.md, Schedules). Each schedule in
 * apps/api/wrangler.jsonc `triggers.crons` maps to its jobs here; a job is an
 * entry point, so it starts a new correlation id (AC-F006-1).
 */
import { OUTBOX_SWEEP_SECONDS } from "@ce/core/constants";
import { toAppError } from "@ce/core/errors";
import type { Logger } from "@ce/core/logger";
import { SECONDS_PER_MINUTE } from "@ce/core/time";
import type { WorkerBindings } from "../config/env.ts";
import {
  createEventRuntime,
  loggerFor,
  type EventRuntime,
  type EventRuntimeOverrides,
} from "../events/runtime.ts";
import { remindApprovers } from "../features/approval/index.ts";
import { dueFollowUps } from "../features/contacts/outcomes/index.ts";
import { exportExpirer } from "../features/data-rights/index.ts";
import { refreshStalePlaces } from "../features/places/index.ts";
import { approveStrongEmails } from "../features/review/index.ts";
import { recheckSendingDomains } from "../features/domains/index.ts";
import { checkPlacementTests } from "../features/mailbox-tools/index.ts";
import { unattendedJob, wakeTasks } from "../features/tasks/index.ts";
import { checkTrackingDomains } from "../features/tracking-domains/index.ts";
import { purgeExpiredTracking } from "../features/tracking/index.ts";
import { purgeExpiredDeliveries, retryWebhooksJob } from "../features/webhooks-out/index.ts";
import { checkAlerts } from "../observability/alerts.ts";
import { archivedWorkspacePurge } from "./archived-purge.ts";
import { eventArchiver } from "./event-archive.ts";
import { purgeOldEvents } from "./event-retention.ts";
import { sweepOutbox } from "./outbox-sweep.ts";
import { refreshStatistics } from "./table-statistics.ts";

/** The cron expression that runs every `seconds` (a whole number of minutes). */
export function cronEvery(seconds: number): string {
  const minutes = Math.max(Math.round(seconds / SECONDS_PER_MINUTE), 1);
  return minutes === 1 ? "* * * * *" : `*/${String(minutes)} * * * *`;
}

export type CronJob = (runtime: EventRuntime, logger: Logger) => Promise<unknown>;

/** Every job with the interval it runs at, in seconds. */
const JOBS: readonly { name: string; everySeconds: number; job: CronJob }[] = [
  // The alert check (AC-F006-4) runs every minute, the smallest Cron interval.
  { name: "alert_check", everySeconds: SECONDS_PER_MINUTE, job: checkAlerts },
  { name: "outbox_sweep", everySeconds: OUTBOX_SWEEP_SECONDS, job: sweepOutbox },
  // The daily DNS recheck of sending domains (AC-F022-2) takes the due ones each minute.
  { name: "domain_recheck", everySeconds: SECONDS_PER_MINUTE, job: recheckSendingDomains },
  // Placement tests (CR-252): where the copies of the due ones landed, each minute.
  { name: "placement_checks", everySeconds: SECONDS_PER_MINUTE, job: checkPlacementTests },
  // Approval reminders and escalations (AC-F030-4) take the due drafts each minute.
  { name: "approval_reminders", everySeconds: SECONDS_PER_MINUTE, job: remindApprovers },
  // First emails that meet every item of a workspace's checklist (CR-241): the due workspaces, each minute.
  {
    name: "auto_approval",
    everySeconds: SECONDS_PER_MINUTE,
    job: (runtime, logger) => approveStrongEmails(runtime, logger),
  },
  // Not-now follow-ups (CR-139): the owners of the threads whose day has come are told, each minute.
  { name: "follow_ups", everySeconds: SECONDS_PER_MINUTE, job: dueFollowUps },
  // Tasks (CR-185): holds that ended, waits that are over and Low tasks that move up, each minute.
  { name: "tasks", everySeconds: SECONDS_PER_MINUTE, job: wakeTasks },
  // Stored stages (CR-230): what reads have not worked out again themselves, each minute.
  { name: "stored_stages", everySeconds: SECONDS_PER_MINUTE, job: refreshStalePlaces },
  // The statistics SQLite chooses indexes by (CR-230): at the top of each hour, when tables have grown.
  { name: "table_statistics", everySeconds: SECONDS_PER_MINUTE, job: refreshStatistics },
  // Work that waits with no agent running (CR-186): the workspace's admins are told.
  { name: "unattended_tasks", everySeconds: SECONDS_PER_MINUTE, job: unattendedJob },
  // Tracking domains (AC-F045-3): pending ones until active, the others daily, the due ones each minute.
  { name: "tracking_domains", everySeconds: SECONDS_PER_MINUTE, job: checkTrackingDomains },
  // Opens and clicks past their retention (AC-F046-3): the due workspaces' expired ones, each minute.
  { name: "tracking_retention", everySeconds: SECONDS_PER_MINUTE, job: purgeExpiredTracking },
  // Outgoing webhooks (AC-F048-1): failed deliveries due for another attempt, each minute.
  { name: "webhook_retries", everySeconds: SECONDS_PER_MINUTE, job: retryWebhooksJob },
  // The delivery log past WEBHOOK_DELIVERY_RETENTION_DAYS (T-082): the due workspaces' old ones, each minute.
  { name: "webhook_retention", everySeconds: SECONDS_PER_MINUTE, job: purgeExpiredDeliveries },
  // Workspace export zips past EXPORT_RETENTION_DAYS (T-069): deleted at the top of each hour.
  { name: "export_retention", everySeconds: SECONDS_PER_MINUTE, job: exportExpirer() },
  // Events past EVENT_LIVE_DAYS (CR-231): moved to files in R2, each workspace once an hour.
  { name: "event_archive", everySeconds: SECONDS_PER_MINUTE, job: eventArchiver() },
  // Events and processed marks past EVENT_RETENTION_DAYS (CR-123): spread over one hour a day.
  { name: "event_retention", everySeconds: SECONDS_PER_MINUTE, job: purgeOldEvents },
  // Archived workspaces past ARCHIVED_WORKSPACE_RETENTION_DAYS (CR-123): each visited once an hour.
  {
    name: "archived_workspace_purge",
    everySeconds: SECONDS_PER_MINUTE,
    job: archivedWorkspacePurge(),
  },
];

/** Schedule to jobs; jobs that share a schedule run together, side by side. */
function bySchedule(
  jobs: typeof JOBS,
): Readonly<Record<string, Readonly<Record<string, CronJob>>>> {
  const schedules: Record<string, Record<string, CronJob>> = {};
  for (const { name, everySeconds, job } of jobs) {
    const cron = cronEvery(everySeconds);
    schedules[cron] = { ...schedules[cron], [name]: job };
  }
  return Object.freeze(schedules);
}

/** Schedule to jobs. Every key must be in `triggers.crons` of wrangler.jsonc. */
export const CRON_JOBS = bySchedule(JOBS);

/**
 * Runs the jobs of one schedule side by side (CR-139), so a slow job (a long
 * outbox backlog, a slow provider) does not hold up the others, the alert
 * check among them. One failing job does not stop the others, and fails the run.
 */
export async function runCron(runtime: EventRuntime, cron: string): Promise<void> {
  const logger = loggerFor(runtime, runtime.newId("cor"), { cron });
  const jobs = Object.entries(CRON_JOBS[cron] ?? {});
  const results = await Promise.allSettled(
    jobs.map(([name, job]) => job(runtime, logger.child({ job: name }))),
  );
  const failures: unknown[] = [];
  results.forEach((result, index) => {
    if (result.status === "fulfilled") return;
    const { code, kind } = toAppError(result.reason);
    logger.error("cron job failed", { job: jobs[index]?.[0], code, kind });
    failures.push(result.reason);
  });
  if (failures.length > 0) throw toAppError(failures[0]);
}

/** The Worker's `scheduled()` handler. */
export async function handleScheduled(
  controller: Pick<ScheduledController, "cron">,
  env: WorkerBindings,
  overrides: EventRuntimeOverrides = {},
): Promise<void> {
  await runCron(createEventRuntime(env, overrides), controller.cron);
}
