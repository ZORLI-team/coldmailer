/** Which items of the checklist one waiting email does not meet (CR-241), as Review shows them. */
import type { Id } from "@ce/core/ids";
import { MS_PER_DAY } from "@ce/core/time";
import {
  and,
  angleReviews,
  angles,
  countAll,
  eq,
  gt,
  type Database,
  type ScopedRepository,
} from "@ce/db";
import type { EventRuntime } from "../../../events/runtime.ts";
import type { AngleRow } from "../../angles/index.ts";
import type { PersonaViewer } from "../../personas/visible.ts";
import { takes } from "../groups/start.ts";
import { visiblePersonaIds } from "../queue.ts";
import { emailConditions, readInARow, type AutoCheck } from "./conditions.ts";
import { rulesOf, type RulesRow } from "./rules.ts";

/** How many emails were approved automatically in the last 24 hours. */
export async function approvedToday(workspace: ScopedRepository, now: number): Promise<number> {
  const [row] = await workspace.aggregate(
    angleReviews,
    { emails: countAll },
    {
      where: and(eq(angleReviews.automatic, true), gt(angleReviews.reviewedAt, now - MS_PER_DAY)),
      groupBy: [],
    },
  );
  return row?.emails ?? 0;
}

/** Whether emails for this persona, written this way, may go without being read; else why not. */
export async function openFor(
  db: Database,
  rules: Pick<RulesRow, "readFirst">,
  approver: PersonaViewer,
  { personaId, writtenWith }: { readonly personaId: string; readonly writtenWith: string },
  now: number,
) {
  if (!(await visiblePersonaIds(db, approver, [personaId])).has(personaId))
    return { campaign: null, missed: "persona" } as const;
  const campaign = await takes(db, approver, personaId, now);
  if (campaign?.status !== "active") return { campaign: null, missed: "campaign" } as const;
  const { readFirst } = rules;
  const read = await readInARow(
    db.forWorkspace(approver.workspaceId),
    campaign,
    writtenWith,
    readFirst,
  );
  return read < readFirst ? ({ campaign, missed: "read" } as const) : { campaign, missed: null };
}

/** The items about the email itself that it does not meet. */
async function missedOf(
  workspace: ScopedRepository,
  rules: RulesRow,
  angle: AngleRow,
): Promise<AutoCheck[]> {
  const own = and(eq(angles.contactId, angle.contactId), eq(angles.runId, angle.runId));
  const found = await Promise.all(
    Object.entries(emailConditions(workspace, rules)).map(async ([check, condition]) => {
      const rows = await workspace.select(angles, { where: and(own, condition), limit: 1 });
      return rows.length === 0 ? [check as AutoCheck] : [];
    }),
  );
  return found.flat();
}

/** How a waiting email stands against the checklist, or null while that is off. */
export async function autoApprovalOf(
  { db, now }: Pick<EventRuntime, "db" | "now">,
  workspaceId: Id<"ws">,
  angle: AngleRow,
): Promise<{ missed: AutoCheck[] } | null> {
  const rules = await rulesOf(db, workspaceId);
  if (rules?.enabled !== true) return null;
  const workspace = db.forWorkspace(workspaceId);
  const { personaId, promptVersion } = angle;
  const approver = { workspaceId, userId: rules.changedBy };
  const [missed, open, today] = await Promise.all([
    missedOf(workspace, rules, angle),
    openFor(db, rules, approver, { personaId, writtenWith: promptVersion ?? "" }, now()),
    approvedToday(workspace, now()),
  ]);
  if (open.missed !== null) missed.push(open.missed);
  // The limit alone holds back only an email that would go otherwise.
  if (missed.length === 0 && today >= rules.perDay) missed.push("today");
  return { missed };
}
