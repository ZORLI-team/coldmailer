/**
 * The `auto_approval` job of the every-minute Cron Trigger (CR-241): each
 * workspace that turned the checklist on is looked at every
 * AUTO_APPROVE_EVERY_MINUTES, and the waiting first emails that meet every
 * item are approved, at most AUTO_APPROVE_BATCH_SIZE at a time and the
 * workspace's own number in 24 hours. Each goes through the approval every
 * other one does, as the person who saved the checklist; one that is
 * refused is left for a person and not tried again until it is rewritten.
 */
import {
  AUTO_APPROVE_BATCH_SIZE,
  AUTO_APPROVE_EVERY_MINUTES,
  AUTO_APPROVE_WORKSPACES,
} from "@ce/core/constants";
import { isAppError, toAppError } from "@ce/core/errors";
import { parseId } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { MS_PER_MINUTE } from "@ce/core/time";
import {
  and,
  angles,
  asc,
  autoApprovalRules,
  countAll,
  eq,
  isNotNull,
  lte,
  type ScopedRepository,
} from "@ce/db";
import type { EventRuntime } from "../../../events/runtime.ts";
import { isWorkspaceActive } from "../../../platform/provisioning/directory.ts";
import type { AngleRow } from "../../angles/index.ts";
import { contactSettingsOf, contactsResolver } from "../../contacts/index.ts";
import { workerDeps, type SequenceDeps } from "../../sequences/deps.ts";
import { approveAngle, type ApproveContext } from "../approve.ts";
import { sellsFor } from "../groups/store.ts";
import { isAboutCampaign } from "../groups/work.ts";
import { strongEmails } from "./conditions.ts";
import { approvedToday, openFor } from "./missed.ts";
import { rulesOf, type RulesRow } from "./rules.ts";
import { takeBackSome } from "./take-back.ts";

const ownRow = (rules: RulesRow) => eq(autoApprovalRules.rulesWorkspaceId, rules.rulesWorkspaceId);

/** Takes the workspace for this run; false when another run, or a change, came first. */
async function claim(runtime: EventRuntime, rules: RulesRow, now: number): Promise<boolean> {
  const wait = rules.takingBack ? 1 : AUTO_APPROVE_EVERY_MINUTES;
  const [rows] = await runtime.db.batch([
    runtime.db
      .forInstance()
      .update(
        autoApprovalRules,
        { dueAt: now + wait * MS_PER_MINUTE },
        and(
          ownRow(rules),
          eq(autoApprovalRules.dueAt, rules.dueAt ?? 0),
          eq(autoApprovalRules.version, rules.version),
        ),
      ),
  ]);
  return rows.length > 0;
}

/** The emails that may go now, at most `limit`: the oldest first, a persona and version at a time. */
async function nextEmails(
  runtime: EventRuntime,
  workspace: ScopedRepository,
  rules: RulesRow,
  limit: number,
) {
  const strong = strongEmails(workspace, rules);
  const kinds = await workspace.aggregate(
    angles,
    { personaId: angles.personaId, writtenWith: angles.promptVersion, emails: countAll },
    { where: strong, groupBy: [angles.personaId, angles.promptVersion] },
  );
  const approver = {
    workspaceId: parseId(rules.rulesWorkspaceId, "ws"),
    userId: rules.changedBy,
  };
  const found: { angle: AngleRow; campaignId: string }[] = [];
  for (const { personaId, writtenWith } of kinds) {
    if (writtenWith === null || found.length >= limit) continue;
    const { campaign, missed } = await openFor(
      runtime.db,
      rules,
      approver,
      {
        personaId,
        writtenWith,
      },
      runtime.now(),
    );
    if (campaign === null || missed !== null) continue;
    const rows = await workspace.select(angles, {
      where: and(
        strong,
        sellsFor(campaign),
        isNotNull(angles.promptVersion),
        eq(angles.promptVersion, writtenWith),
      ),
      orderBy: [asc(angles.writtenAt), asc(angles.contactId)],
      limit: limit - found.length,
    });
    found.push(...rows.map((angle) => ({ angle, campaignId: campaign.id })));
  }
  return found;
}

/** Leaves the email for a person, unless it was written again meanwhile. */
async function leaveForPerson(workspace: ScopedRepository, angle: AngleRow, code: string) {
  await workspace.update(
    angles,
    { autoRefused: code },
    and(
      eq(angles.contactId, angle.contactId),
      eq(angles.runId, angle.runId),
      eq(angles.writtenAt, angle.writtenAt),
    ),
  );
}

async function approveIn(
  runtime: EventRuntime,
  logger: Logger,
  deps: SequenceDeps,
  rules: RulesRow,
): Promise<number> {
  const workspaceId = parseId(rules.rulesWorkspaceId, "ws");
  const workspace = runtime.db.forWorkspace(workspaceId);
  const left = rules.perDay - (await approvedToday(workspace, runtime.now()));
  if (left <= 0) return 0;
  const emails = await nextEmails(
    runtime,
    workspace,
    rules,
    Math.min(left, AUTO_APPROVE_BATCH_SIZE),
  );
  if (emails.length === 0) return 0;
  const { baseUrl, changedBy: userId, version } = rules;
  const context: ApproveContext = {
    enrolling: {
      runtime,
      logger,
      runs: await deps.runs(logger),
      baseUrl,
      correlationId: logger.correlationId,
      userId,
      workspaceId,
    },
    gate: {
      runtime,
      logger,
      settings: contactSettingsOf(runtime, logger, workspaceId),
      resolver: await contactsResolver(runtime, logger),
    },
  };
  const closed = new Set<string>();
  let approved = 0;
  for (const { angle, campaignId } of emails) {
    if (closed.has(campaignId)) continue;
    // Turned off or changed since: nothing more goes by the old rules.
    const now = await rulesOf(runtime.db, workspaceId);
    if (now?.enabled !== true || now.version !== version) break;
    const { contactId, runId, writtenAt } = angle;
    try {
      await approveAngle(
        context,
        { workspaceId, userId },
        { contactId, runId, campaignId, writtenAt, automatic: true },
      );
      approved += 1;
    } catch (error) {
      if (!isAppError(error) || error.kind !== "permanent") throw error;
      logger.info("email not approved automatically", { contactId, code: error.code });
      if (isAboutCampaign(error.code)) closed.add(campaignId);
      else await leaveForPerson(workspace, angle, error.code);
    }
  }
  return approved;
}

/** One run of the job; answers how many emails it approved. */
export async function approveStrongEmails(
  runtime: EventRuntime,
  logger: Logger,
  deps: SequenceDeps = workerDeps,
): Promise<{ approved: number }> {
  const now = runtime.now();
  const due = await runtime.db.forInstance().select(autoApprovalRules, {
    where: lte(autoApprovalRules.dueAt, now),
    orderBy: [asc(autoApprovalRules.dueAt)],
    limit: AUTO_APPROVE_WORKSPACES,
  });
  let approved = 0;
  for (const rules of due) {
    const workspaceId = parseId(rules.rulesWorkspaceId, "ws");
    try {
      if (!(await claim(runtime, rules, now))) continue;
      if (!(await isWorkspaceActive(runtime.db, workspaceId))) continue;
      if (rules.takingBack) {
        const { correlationId } = logger;
        const runs = await deps.runs(logger);
        await takeBackSome({ runtime, logger, runs, correlationId }, rules);
      } else if (rules.enabled) approved += await approveIn(runtime, logger, deps, rules);
    } catch (error) {
      // Looked at again next time; the other workspaces go on.
      const { code, kind } = toAppError(error);
      logger.warn("emails not approved automatically", { workspaceId, code, kind });
    }
  }
  if (approved > 0) logger.info("emails approved automatically", { approved });
  return { approved };
}
