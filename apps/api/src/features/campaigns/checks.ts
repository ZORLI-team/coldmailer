/**
 * Launch checks (AC-F042-1): a campaign launches only when every one
 * passes. In order:
 *
 * - the workspace has named its main domain (CR-139), so its everyday mail
 *   is never sent cold by mistake;
 * - its pool has a mailbox, and every mailbox in it can send
 *   (`usableMailbox`) from a sending domain that passes its DNS checks and
 *   may carry cold email (`sendingAllowed`: not the main domain, within
 *   MAX_MAILBOXES_PER_DOMAIN);
 * - its compliance footer is set, its own or the workspace's (CR-164): a
 *   postal address and an opt-out line;
 * - its sequence's emails and its own subject lines use only the AI slots
 *   written for each person: the first email's and the follow-ups' (CR-220),
 *   so an approved angle can be enrolled;
 * - every company and mailbox tag its emails, footer and signatures use has
 *   a value (CR-164), for each mailbox that lacks one;
 * - its last day, when it has one, has not passed (CR-260).
 */
import { isAppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { WRITTEN_SLOTS } from "@ce/core/tasks";
import { slotsOf } from "@ce/core/templates";
import type { EventRuntime } from "../../events/runtime.ts";
import { DEFAULT_FIRST_EMAIL } from "../angles/template.ts";
// From its own file: DOMAIN_PROBLEMS reads it as this file loads, inside an import cycle.
import { DOMAIN_ERRORS } from "../domains/errors.ts";
import { domainSettings, sendingAllowed } from "../domains/index.ts";
import { missingMergeTags } from "../merge-tags/missing.ts";
import { usableMailbox } from "../mailboxes/index.ts";
import { campaignEnded } from "../sequences/campaign-end.ts";
import { completeFooter, sequenceDefinition, workspaceFooter } from "../sequences/index.ts";
import { poolOf, type CampaignRow } from "./store.ts";

export const LAUNCH_PROBLEMS = Object.freeze([
  "pool_empty",
  "mailbox_unusable",
  "domain_not_added",
  "domain_failing",
  "main_domain",
  "main_domain_unset",
  "too_many_mailboxes",
  "footer_missing",
  "sequence_slots",
  "tags_empty",
  "end_date_passed",
] as const);
export type LaunchProblem = (typeof LAUNCH_PROBLEMS)[number];

export interface LaunchCheck {
  readonly key: "main_domain" | "pool" | "mailbox" | "footer" | "sequence" | "tags" | "end_date";
  readonly mailboxId: string | null;
  readonly ok: boolean;
  readonly problem: LaunchProblem | null;
  /** For `sequence_slots`: the AI slots no angle fills; for `tags_empty`: the tags without a value. */
  readonly slots: readonly string[];
}

const DOMAIN_PROBLEMS: Readonly<Record<string, LaunchProblem>> = Object.freeze({
  [DOMAIN_ERRORS.notAdded.code]: "domain_not_added",
  [DOMAIN_ERRORS.notPassing.code]: "domain_failing",
  [DOMAIN_ERRORS.mainDomain.code]: "main_domain",
  [DOMAIN_ERRORS.tooManyMailboxes.code]: "too_many_mailboxes",
});

/** The AI slots the angle writer fills for a first email (read when asked: modules load in a cycle). */
export function angleSlots(): string[] {
  return slotsOf(DEFAULT_FIRST_EMAIL.subject, DEFAULT_FIRST_EMAIL.body)
    .filter((slot) => slot.kind === "ai")
    .map((slot) => slot.name);
}

const check = (
  key: LaunchCheck["key"],
  problem: LaunchProblem | null,
  mailboxId: string | null = null,
  slots: readonly string[] = [],
): LaunchCheck => ({ key, mailboxId, ok: problem === null, problem, slots });

async function mailboxCheck(
  runtime: EventRuntime,
  logger: Logger,
  workspaceId: Id<"ws">,
  mailboxId: Id<"mbx">,
  mainDomain: string | null,
): Promise<LaunchCheck> {
  try {
    const mailbox = await usableMailbox(runtime.db, workspaceId, mailboxId);
    await sendingAllowed(runtime.db, {
      workspaceId,
      mailboxId,
      address: mailbox.address,
      purpose: "cold",
      mainDomain,
    });
    return check("mailbox", null, mailboxId);
  } catch (error) {
    if (!isAppError(error)) throw error;
    return check("mailbox", DOMAIN_PROBLEMS[error.code] ?? "mailbox_unusable", mailboxId);
  }
}

async function emailsOf(runtime: EventRuntime, workspaceId: Id<"ws">, sequenceId: string) {
  const { steps } = await sequenceDefinition(runtime, workspaceId, sequenceId);
  return steps.flatMap((step) => [step.subject ?? "", step.body]);
}

/** The AI slots the emails and subject lines need that nobody writes. */
function unfilledSlots(emails: readonly string[]): string[] {
  // An older angle's template may name slots of its own.
  const written = [...WRITTEN_SLOTS, ...angleSlots()];
  return slotsOf(...emails)
    .filter((slot) => slot.kind === "ai" && slot.required && !written.includes(slot.name))
    .map((slot) => slot.name);
}

export async function launchChecks(
  runtime: EventRuntime,
  logger: Logger,
  workspaceId: Id<"ws">,
  campaign: CampaignRow,
): Promise<LaunchCheck[]> {
  const [pool, emails, shared, mainDomain] = await Promise.all([
    poolOf(runtime.db, workspaceId, campaign.id),
    emailsOf(runtime, workspaceId, campaign.sequenceId),
    workspaceFooter(runtime, logger, workspaceId),
    domainSettings(runtime, logger).mainDomain(workspaceId),
  ]);
  const checks: LaunchCheck[] = [
    check("main_domain", mainDomain === null ? "main_domain_unset" : null),
    check("pool", pool.length === 0 ? "pool_empty" : null),
  ];
  for (const entry of pool)
    checks.push(
      await mailboxCheck(runtime, logger, workspaceId, entry.mailboxId as Id<"mbx">, mainDomain),
    );
  const footer = campaign.footer === null ? shared : completeFooter(campaign.footer);
  checks.push(check("footer", footer === null ? "footer_missing" : null));
  const slots = unfilledSlots([...emails, ...campaign.subjects]);
  checks.push(check("sequence", slots.length === 0 ? null : "sequence_slots", null, slots));
  const missing = await missingMergeTags(runtime.db.forWorkspace(workspaceId), {
    mailboxIds: pool.map((entry) => entry.mailboxId),
    emails: [...emails, ...campaign.subjects],
    footer,
  });
  if (missing.length === 0) checks.push(check("tags", null));
  for (const each of missing) checks.push(check("tags", "tags_empty", each.mailboxId, each.tags));
  if (campaign.endsOn !== null)
    checks.push(
      check("end_date", campaignEnded(campaign, runtime.now()) ? "end_date_passed" : null),
    );
  return checks;
}
