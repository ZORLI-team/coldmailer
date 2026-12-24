/**
 * The persona proposals' rows and the feedback they are worked out from:
 * the persona's newest calibration marks and review rejections (at most
 * REVIEW_FEEDBACK_MAX of each), with what scoring decided about each
 * company and what the import and research named.
 */
import { REVIEW_FEEDBACK_MAX } from "@ce/core/constants";
import { FIT_TURN_AWAY_RULES, type FitTurnAwayRule } from "@ce/core/fit";
import {
  and,
  angleReviews,
  calibrationMarks,
  desc,
  eq,
  personaProposals,
  type Row,
  type ScopedQuery,
  type ScopedRepository,
} from "@ce/db";
import { briefsOf, companiesById, contactsById, fitsOf } from "../store.ts";
import type { Feedback, Proposal } from "./propose.ts";

export type ProposalRow = Row<typeof personaProposals>;

const isRule = (rule: string | null): rule is FitTurnAwayRule =>
  rule !== null && (FIT_TURN_AWAY_RULES as readonly string[]).includes(rule);

export async function feedbackFor(
  workspace: ScopedRepository,
  personaId: string,
): Promise<Feedback> {
  const [marks, rejections] = await Promise.all([
    workspace.select(calibrationMarks, {
      where: eq(calibrationMarks.personaId, personaId),
      orderBy: [desc(calibrationMarks.markedAt)],
      limit: REVIEW_FEEDBACK_MAX,
    }),
    workspace.select(angleReviews, {
      where: and(eq(angleReviews.personaId, personaId), eq(angleReviews.decision, "rejected")),
      orderBy: [desc(angleReviews.reviewedAt)],
      limit: REVIEW_FEEDBACK_MAX,
    }),
  ]);
  const companyIds = [...marks, ...rejections].map((row) => row.companyId);
  const [companies, fits, briefs, contacts] = await Promise.all([
    companiesById(workspace, companyIds),
    fitsOf(
      workspace,
      marks.map((row) => row.companyId),
      personaId,
    ),
    briefsOf(
      workspace,
      marks.map((row) => row.companyId),
      personaId,
    ),
    contactsById(
      workspace,
      rejections.map((row) => row.contactId),
    ),
  ]);
  const company = new Map(companies.map((row) => [row.id, row]));
  const fit = new Map(fits.map((row) => [row.companyId, row]));
  const brief = new Map(briefs.map((row) => [row.companyId, row.brief]));
  const contact = new Map(contacts.map((row) => [row.id, row]));
  return {
    marks: marks.map((row) => {
      const found = company.get(row.companyId);
      const scored = fit.get(row.companyId);
      return {
        mark: row.mark,
        industry: found?.industry ?? null,
        employees: found?.employees ?? null,
        location: found?.location ?? null,
        text: [found?.industry ?? "", brief.get(row.companyId) ?? ""].join("\n"),
        fit:
          scored === undefined
            ? null
            : {
                status: scored.status,
                source: scored.source,
                score: scored.score,
                rule: isRule(scored.rule) ? scored.rule : null,
              },
      };
    }),
    rejections: rejections.flatMap((row) =>
      row.reason === "not_a_fit" ||
      row.reason === "wrong_person" ||
      row.reason === "already_customer"
        ? [
            {
              reason: row.reason,
              title: contact.get(row.contactId)?.title ?? null,
              industry: company.get(row.companyId)?.industry ?? null,
            },
          ]
        : [],
    ),
  };
}

export async function proposalsOf(
  workspace: ScopedRepository,
  personaId: string,
): Promise<ProposalRow[]> {
  return await workspace.select(personaProposals, {
    where: eq(personaProposals.personaId, personaId),
    orderBy: [desc(personaProposals.signals), desc(personaProposals.key)],
  });
}

/**
 * The queries that leave the persona's proposals as `found`: new ones open,
 * open ones refreshed, open ones no longer supported removed; an applied or
 * dismissed proposal stays as the person left it.
 */
export function syncProposalQueries(
  workspace: ScopedRepository,
  personaId: string,
  version: number,
  existing: readonly ProposalRow[],
  found: readonly Proposal[],
): ScopedQuery<unknown>[] {
  const known = new Map(existing.map((row) => [row.key, row]));
  const keys = new Set(found.map((each) => each.key));
  const queries: ScopedQuery<unknown>[] = [];
  for (const row of existing)
    if (row.status === "open" && !keys.has(row.key))
      queries.push(
        workspace.delete(
          personaProposals,
          and(eq(personaProposals.personaId, personaId), eq(personaProposals.key, row.key)),
        ),
      );
  for (const each of found) {
    const row = known.get(each.key);
    const change = { kind: each.change.kind, value: each.change.value };
    if (row === undefined)
      queries.push(
        workspace.insert(personaProposals, {
          personaId,
          key: each.key,
          change,
          signals: each.signals,
          basedOnVersion: version,
          status: "open",
          decidedBy: null,
          decidedAt: null,
        }),
      );
    else if (row.status === "open")
      queries.push(
        workspace.update(
          personaProposals,
          { change, signals: each.signals, basedOnVersion: version },
          and(eq(personaProposals.personaId, personaId), eq(personaProposals.key, each.key)),
        ),
      );
  }
  return queries;
}

export function decideProposalQuery(
  workspace: ScopedRepository,
  personaId: string,
  key: string,
  decision: { status: "applied" | "dismissed"; by: string; at: number },
): ScopedQuery<unknown> {
  return workspace.update(
    personaProposals,
    { status: decision.status, decidedBy: decision.by, decidedAt: decision.at },
    and(
      eq(personaProposals.personaId, personaId),
      eq(personaProposals.key, key),
      eq(personaProposals.status, "open"),
    ),
  );
}
