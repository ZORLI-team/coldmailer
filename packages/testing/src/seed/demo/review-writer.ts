/**
 * The demo's review queue and calibration (T-052). The people the demo
 * sequence already enrolled were approved from their angles (one with an
 * edit), so the queue holds the rest. The demo persona's calibration samples
 * the seven agencies; five are marked, and the not-fit mark on Lumen Works
 * (scored 66) suggests raising the fit threshold to 67, as the proposals
 * handler would. Rewritten on every seed.
 */
import {
  angleReviews,
  calibrationMarks,
  calibrations,
  eq,
  inArray,
  personaProposals,
  type ScopedQuery,
} from "@ce/db";
import { MS_PER_HOUR } from "@ce/core/time";
import { demoResearchRunId } from "./research-writer.ts";
import { DEMO_ENROLLMENTS } from "./sequences-data.ts";
import { demoSequenceId } from "./sequences-writer.ts";
import { demoMailboxId, type DemoWriteContext, type DemoWriter } from "./writers.ts";

/** The person whose approval the demo records as edited. */
const EDITED = "maya";
/** The demo's calibration marks, by company name. */
const MARKS: Readonly<Record<string, "fit" | "not_fit">> = {
  "Copperleaf Digital": "fit",
  "Northwind Studio": "fit",
  "Lumen Works": "not_fit",
  "Fieldnote Design": "fit",
  "Blue Kettle Marketing": "fit",
};
/** The company marked not a fit that scoring let in; the marks suggest a threshold just above it. */
const LET_IN = "Lumen Works";

function approvals(context: DemoWriteContext) {
  const { data, now, target } = context;
  return DEMO_ENROLLMENTS.flatMap((enrollment) => {
    const contact = data.contacts.find((each) => each.email.startsWith(`${enrollment.contact}@`));
    const index = data.companies.findIndex((company) => company.id === contact?.companyId);
    if (contact === undefined || index < 0) return [];
    return [
      {
        contactId: contact.id,
        runId: demoResearchRunId(index),
        companyId: contact.companyId,
        personaId: data.persona.id,
        personaVersion: data.persona.version,
        decision: "approved" as const,
        reason: null,
        edited: enrollment.contact === EDITED,
        slots: null,
        sequenceId: demoSequenceId(),
        mailboxId: demoMailboxId(),
        enrollmentId: null,
        reviewedBy: target.ownerId,
        reviewedAt: now - (enrollment.enrolledAgo * 24 + 1) * MS_PER_HOUR,
      },
    ];
  });
}

export const reviewWriter: DemoWriter = {
  name: "review",
  write(context: DemoWriteContext) {
    const { db, workspaceId, data, now, target } = context;
    const workspace = db.forWorkspace(workspaceId);
    const reviewed = approvals(context);
    const marks = data.companies.flatMap((company) => {
      const mark = MARKS[company.name];
      return mark === undefined
        ? []
        : [
            {
              personaId: data.persona.id,
              companyId: company.id,
              personaVersion: data.persona.version,
              mark,
              markedBy: target.ownerId,
              markedAt: now - MS_PER_HOUR,
            },
          ];
    });
    const raised = (data.companies.find((company) => company.name === LET_IN)?.fit ?? 0) + 1;
    const queries: ScopedQuery<unknown>[] = [
      workspace.delete(
        angleReviews,
        inArray(
          angleReviews.contactId,
          data.contacts.map((contact) => contact.id),
        ),
      ),
      workspace.delete(calibrations, eq(calibrations.personaId, data.persona.id)),
      workspace.delete(calibrationMarks, eq(calibrationMarks.personaId, data.persona.id)),
      workspace.delete(personaProposals, eq(personaProposals.personaId, data.persona.id)),
      // One insert per approval: D1 binds at most 100 values a statement.
      ...reviewed.map((row) => workspace.insert(angleReviews, row)),
      workspace.insert(calibrations, {
        personaId: data.persona.id,
        personaVersion: data.persona.version,
        companyIds: data.companies.map((company) => company.id),
        startedBy: target.ownerId,
        startedAt: now - 2 * MS_PER_HOUR,
      }),
      workspace.insert(calibrationMarks, marks),
      workspace.insert(personaProposals, {
        personaId: data.persona.id,
        key: `raise_threshold:${String(raised)}`,
        change: { kind: "raise_threshold", value: raised },
        signals: 1,
        basedOnVersion: data.persona.version,
        status: "open",
        decidedBy: null,
        decidedAt: null,
      }),
    ];
    for (const query of queries) context.uow.add(query);
    // The approvals, the calibration, its marks and the proposal.
    return reviewed.length + 1 + marks.length + 1;
  },
};
