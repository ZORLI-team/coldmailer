/**
 * A workspace's checklist for approving first emails automatically
 * (CR-241): the saved row, and what applies until one is saved. It is off
 * until an Owner or Admin turns it on, and every change is audited.
 */
import {
  AUTO_APPROVE_PER_DAY,
  AUTO_APPROVE_READ_FIRST,
  AUTO_APPROVE_SCORE,
} from "@ce/core/constants";
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { and, auditLog, autoApprovalRules, eq, type Database, type Row } from "@ce/db";
import type { PersonaViewer } from "../../personas/visible.ts";
import type { DecisionContext } from "../reject.ts";

export type RulesRow = Row<typeof autoApprovalRules>;

/** The items an admin chooses. */
export interface AutoRules {
  readonly enabled: boolean;
  readonly minScore: number;
  readonly allowGuessed: boolean;
  readonly readFirst: number;
  readonly perDay: number;
}

export const DEFAULT_RULES: AutoRules = Object.freeze({
  enabled: false,
  minScore: AUTO_APPROVE_SCORE,
  allowGuessed: false,
  readFirst: AUTO_APPROVE_READ_FIRST,
  perDay: AUTO_APPROVE_PER_DAY,
});

export const choicesOf = ({
  enabled,
  minScore,
  allowGuessed,
  readFirst,
  perDay,
}: AutoRules): AutoRules => ({ enabled, minScore, allowGuessed, readFirst, perDay });

export async function rulesOf(db: Database, workspaceId: Id<"ws">): Promise<RulesRow | null> {
  const [row] = await db.forInstance().select(autoApprovalRules, {
    where: eq(autoApprovalRules.rulesWorkspaceId, workspaceId),
    limit: 1,
  });
  return row ?? null;
}

interface Save {
  readonly rules: AutoRules;
  /** The version the change is based on; 0 when nothing was saved yet. */
  readonly version: number;
  readonly baseUrl: string;
  /** Also take back what was approved this way and has not been sent. */
  readonly takeBack?: boolean;
}

/** Saves the checklist as the member's own; one that changed meanwhile is refused. */
export async function saveRules(
  { runtime, logger, correlationId }: DecisionContext,
  { workspaceId, userId }: PersonaViewer,
  { rules, version, baseUrl, takeBack = false }: Save,
): Promise<RulesRow> {
  const { db } = runtime;
  const instance = db.forInstance();
  const before = await rulesOf(db, workspaceId);
  const changed = new AppError(CORE_ERRORS.conflict, {
    message: "This checklist changed since you loaded it. Load it again and retry.",
  });
  if ((before?.version ?? 0) !== version) throw changed;
  const now = runtime.now();
  // Turned on again, nothing more is taken back.
  const takingBack = !rules.enabled && (takeBack || before?.takingBack === true);
  const fields = {
    ...rules,
    takingBack,
    stopReason: null,
    baseUrl,
    version: version + 1,
    changedBy: userId,
    changedAt: now,
    dueAt: rules.enabled || takingBack ? now : null,
  };
  const own = eq(autoApprovalRules.rulesWorkspaceId, workspaceId);
  const [saved] = await db.batch([
    before === null
      ? instance.insert(autoApprovalRules, { rulesWorkspaceId: workspaceId, ...fields })
      : instance.update(
          autoApprovalRules,
          fields,
          and(own, eq(autoApprovalRules.version, version)),
        ),
  ]);
  const row = saved[0];
  if (row === undefined) throw changed;
  await db.batch([
    db.forWorkspace(workspaceId).insert(auditLog, {
      actor: userId,
      action: "auto_approval.changed",
      subject: `workspace:${workspaceId}`,
      before: before === null ? null : { ...choicesOf(before) },
      after: { ...choicesOf(rules), takeBack },
      correlationId,
    }),
  ]);
  logger.info("automatic approval changed", { enabled: rules.enabled, takeBack });
  return row;
}
