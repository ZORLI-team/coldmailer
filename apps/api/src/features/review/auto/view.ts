/** The checklist as its screen shows it (CR-241): the rules, how near each campaign is, and what went. */
import { AUTO_APPROVE_SHOWN } from "@ce/core/constants";
import {
  angleReviews,
  angles,
  campaigns,
  desc,
  eq,
  isNotNull,
  and,
  type ScopedRepository,
} from "@ce/db";
import type { PersonaViewer } from "../../personas/visible.ts";
import { sellsFor } from "../groups/store.ts";
import { unsent } from "../groups/undo.ts";
import { visiblePersonaIds } from "../queue.ts";
import type { DecisionContext } from "../reject.ts";
import { companiesById, contactsById } from "../store.ts";
import { readInARow } from "./conditions.ts";
import { approvedToday } from "./missed.ts";
import { choicesOf, DEFAULT_RULES, rulesOf, type AutoRules } from "./rules.ts";
import { countUnsent } from "./take-back.ts";

/** The running campaigns, each with how many of its newest emails were read in a row. */
async function campaignsView(
  { runtime: { db } }: DecisionContext,
  member: PersonaViewer,
  { readFirst }: AutoRules,
) {
  const workspace = db.forWorkspace(member.workspaceId);
  const running = await workspace.select(campaigns, {
    where: eq(campaigns.status, "active"),
    orderBy: [desc(campaigns.id)],
    limit: AUTO_APPROVE_SHOWN,
  });
  const visible = await visiblePersonaIds(
    db,
    member,
    running.map(({ personaId }) => personaId),
  );
  return await Promise.all(
    running
      .filter(({ personaId }) => visible.has(personaId))
      .map(async (campaign) => {
        const [newest] = await workspace.select(angles, {
          where: and(sellsFor(campaign), isNotNull(angles.promptVersion)),
          orderBy: [desc(angles.writtenAt)],
          limit: 1,
        });
        const writtenWith = newest?.promptVersion ?? null;
        const read =
          writtenWith === null ? 0 : await readInARow(workspace, campaign, writtenWith, readFirst);
        return { campaignId: campaign.id, name: campaign.name, read };
      }),
  );
}

/** The newest automatic approvals the member may see. */
async function newestView(
  { runtime: { db } }: DecisionContext,
  member: PersonaViewer,
  workspace: ScopedRepository,
) {
  const newest = await workspace.select(angleReviews, {
    where: eq(angleReviews.automatic, true),
    orderBy: [desc(angleReviews.reviewedAt)],
    limit: AUTO_APPROVE_SHOWN,
  });
  const visible = await visiblePersonaIds(
    db,
    member,
    newest.map(({ personaId }) => personaId),
  );
  const rows = newest.filter(({ personaId }) => visible.has(personaId));
  const [people, companies, waiting] = await Promise.all([
    contactsById(
      workspace,
      rows.map(({ contactId }) => contactId),
    ),
    companiesById(
      workspace,
      rows.map(({ companyId }) => companyId),
    ),
    unsent(workspace, rows),
  ]);
  const person = new Map(people.map((row) => [row.id, row.name]));
  const company = new Map(companies.map((row) => [row.id, row.name ?? row.domain]));
  const open = new Set(waiting.map(({ enrollment }) => enrollment.id));
  return rows.map(({ contactId, companyId, runId, reviewedAt, enrollmentId }) => ({
    contactId,
    runId,
    contactName: person.get(contactId) ?? null,
    companyName: company.get(companyId) ?? "",
    approvedAt: reviewedAt,
    waiting: open.has(enrollmentId ?? ""),
  }));
}

export async function autoApprovalView(context: DecisionContext, member: PersonaViewer) {
  const { runtime } = context;
  const workspace = runtime.db.forWorkspace(member.workspaceId);
  const row = await rulesOf(runtime.db, member.workspaceId);
  const rules = row === null ? DEFAULT_RULES : choicesOf(row);
  const [today, waiting, running, newest] = await Promise.all([
    approvedToday(workspace, runtime.now()),
    countUnsent(workspace),
    campaignsView(context, member, rules),
    newestView(context, member, workspace),
  ]);
  return {
    ...rules,
    version: row?.version ?? 0,
    changedBy: row?.changedBy ?? null,
    changedAt: row?.changedAt ?? null,
    stopReason: row?.stopReason ?? null,
    takingBack: row?.takingBack ?? false,
    approvedToday: today,
    unsent: waiting,
    campaigns: running,
    newest,
  };
}
