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
 * - its compliance footer is set: a postal address and an opt-out line;
 * - its sequence's emails use only the AI slots the angle writer fills
 *   (subject, opener, bridge, ask), so an approved angle can be enrolled.
 */
import { isAppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { slotsOf } from "@ce/core/templates";
import type { EventRuntime } from "../../events/runtime.ts";
import { DEFAULT_FIRST_EMAIL } from "../angles/template.ts";
import { DOMAIN_ERRORS, domainSettings, sendingAllowed } from "../domains/index.ts";
import { usableMailbox } from "../mailboxes/index.ts";
import { sequenceDefinition } from "../sequences/index.ts";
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
] as const);
export type LaunchProblem = (typeof LAUNCH_PROBLEMS)[number];

export interface LaunchCheck {
  readonly key: "main_domain" | "pool" | "mailbox" | "footer" | "sequence";
  readonly mailboxId: string | null;
  readonly ok: boolean;
  readonly problem: LaunchProblem | null;
  /** For `sequence_slots`: the AI slots no angle fills. */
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

/** The AI slots the sequence's emails need that no angle fills. */
export async function unfilledSlots(
  runtime: EventRuntime,
  workspaceId: Id<"ws">,
  sequenceId: string,
): Promise<string[]> {
  const { steps } = await sequenceDefinition(runtime, workspaceId, sequenceId);
  return slotsOf(...steps.flatMap((step) => [step.subject ?? "", step.body]))
    .filter((slot) => slot.kind === "ai" && slot.required && !angleSlots().includes(slot.name))
    .map((slot) => slot.name);
}

export async function launchChecks(
  runtime: EventRuntime,
  logger: Logger,
  workspaceId: Id<"ws">,
  campaign: CampaignRow,
): Promise<LaunchCheck[]> {
  const [pool, mainDomain] = await Promise.all([
    poolOf(runtime.db, workspaceId, campaign.id),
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
  const footer = campaign.footer;
  const footerSet =
    footer !== null && footer.postalAddress.trim() !== "" && footer.optOutLine.trim() !== "";
  checks.push(check("footer", footerSet ? null : "footer_missing"));
  const slots = await unfilledSlots(runtime, workspaceId, campaign.sequenceId);
  checks.push(check("sequence", slots.length === 0 ? null : "sequence_slots", null, slots));
  return checks;
}
