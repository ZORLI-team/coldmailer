/**
 * One contact's angle as the review screen shows it (F-041): the first
 * email with its numbered claims, each claim's stored snippets and the page
 * (or offer) they come from, the use case and pain, the checks a flagged
 * angle failed, the company's fit and brief, the contact's checked address,
 * and the decision once one is made. The newest angle of the contact is the
 * one reviewed; a person who may not see its persona is told it does not
 * exist.
 */
import { AppError } from "@ce/core/errors";
import { renderTemplate, slotsOf } from "@ce/core/templates";
import type { AngleClaim, Database } from "@ce/db";
import { evidenceOf } from "../../workflows/research/store.ts";
import { flat } from "../drafting/check/text.ts";
import { dataValuesOf, type AngleRow } from "../angles/index.ts";
import { findPersona } from "../personas/store.ts";
import type { PersonaViewer } from "../personas/visible.ts";
import { REVIEW_ERRORS } from "./errors.ts";
import { REJECT_REASONS, type RejectReason } from "./events.ts";
import { addressOf, visiblePersonaIds } from "./queue.ts";
import {
  briefsOf,
  companiesById,
  contactsById,
  emailsOfContacts,
  fitsOf,
  newestAngle,
  reviewOf,
  type CompanyRow,
  type ContactRow,
  type ReviewRow,
} from "./store.ts";

/** `<company>/research/<run>/evidence/<rank>`, as research stores evidence ids. */
const EVIDENCE_ID = /^(co_[0-9A-Z]+)\/research\/(\d+)\/evidence\/(\d+)$/;

/** The AI slots of the angle's first email, in the order the email uses them. */
export function aiSlotsOf(angle: Pick<AngleRow, "template">): string[] {
  const names = [angle.template.subject, angle.template.body].flatMap((text) =>
    slotsOf(text)
      .filter((slot) => slot.kind === "ai")
      .map((slot) => slot.name),
  );
  return [...new Set(names)];
}

/** The text of each AI slot as it stands: the edit saved before a decision, else the model's. */
export function slotTextsOf(
  angle: Pick<AngleRow, "slots" | "editedSlots">,
): Readonly<Record<string, string>> {
  return angle.editedSlots ?? angle.slots;
}

/** The first email as it stands: an edited one is rendered from its slots, with the contact's facts. */
function emailOf(
  angle: AngleRow,
  contact: ContactRow | undefined,
  company: CompanyRow | undefined,
): { subject: string; body: string } | null {
  if (angle.editedSlots === null)
    return angle.subject === null || angle.body === null
      ? null
      : { subject: angle.subject, body: angle.body };
  const { subject, text } = renderTemplate(angle.template, {
    ai: angle.editedSlots,
    data: dataValuesOf({
      contact: { name: contact?.name ?? null, firstName: contact?.firstName ?? null },
      company: { name: company?.name ?? null, domain: company?.domain ?? "" },
    }),
  });
  return { subject, body: text };
}

/** The claims still in the email: an edit may have taken one out. */
function claimsIn(angle: AngleRow, email: { subject: string; body: string } | null) {
  if (angle.editedSlots === null || email === null) return angle.claims;
  const text = flat(`${email.subject}\n${email.body}`);
  return angle.claims.filter((claim) => text.includes(flat(claim.text)));
}

interface Page {
  readonly title: string | null;
  readonly url: string;
}

async function pagesOf(db: Database, workspaceId: string, claims: readonly AngleClaim[]) {
  const workspace = db.forWorkspace(workspaceId);
  const runs = new Map<string, { companyId: string; run: number }>();
  for (const claim of claims)
    for (const source of claim.sources) {
      const match = EVIDENCE_ID.exec(source.id);
      if (match?.[1] !== undefined)
        runs.set(`${match[1]}/${match[2] ?? ""}`, {
          companyId: match[1],
          run: Number(match[2]),
        });
    }
  const pages = new Map<string, Page>();
  for (const { companyId, run } of runs.values())
    for (const row of await evidenceOf(workspace, companyId, run))
      pages.set(`${companyId}/research/${String(run)}/evidence/${String(row.rank)}`, {
        title: row.pageTitle,
        url: row.sourceUrl,
      });
  return pages;
}

function claimsView(claims: readonly AngleClaim[], pages: ReadonlyMap<string, Page>) {
  return claims.map((claim, index) => ({
    number: index + 1,
    text: claim.text,
    about: claim.about,
    sources: claim.sources.map((source) => {
      const page = pages.get(source.id);
      return {
        quote: source.quote,
        kind: EVIDENCE_ID.test(source.id) ? ("evidence" as const) : ("offer" as const),
        pageTitle: page?.title ?? null,
        url: page?.url ?? null,
      };
    }),
  }));
}

const isReason = (reason: string | null): reason is RejectReason =>
  reason !== null && (REJECT_REASONS as readonly string[]).includes(reason);

/** A decision as the API answers it. */
export function decisionOf(review: ReviewRow) {
  return {
    decision: review.decision,
    reason: isReason(review.reason) ? review.reason : null,
    edited: review.edited,
    sequenceId: review.sequenceId,
    enrollmentId: review.enrollmentId,
    reviewedBy: review.reviewedBy,
    reviewedAt: review.reviewedAt,
  };
}

/** The contact's newest angle, if the member may see its persona; else 404 `review.not_found`. */
export async function reviewableAngle(
  db: Database,
  member: PersonaViewer,
  contactId: string,
): Promise<AngleRow> {
  const angle = await newestAngle(db.forWorkspace(member.workspaceId), contactId);
  if (
    angle === null ||
    !(await visiblePersonaIds(db, member, [angle.personaId])).has(angle.personaId)
  )
    throw new AppError(REVIEW_ERRORS.notFound);
  return angle;
}

export async function reviewDetail(db: Database, member: PersonaViewer, contactId: string) {
  const angle = await reviewableAngle(db, member, contactId);
  const workspace = db.forWorkspace(member.workspaceId);
  const [[company], [contact], emails, [fit], [brief], persona, review, pages] = await Promise.all([
    companiesById(workspace, [angle.companyId]),
    contactsById(workspace, [angle.contactId]),
    emailsOfContacts(workspace, [angle.contactId]),
    fitsOf(workspace, [angle.companyId], angle.personaId),
    briefsOf(workspace, [angle.companyId], angle.personaId),
    findPersona(workspace, angle.personaId),
    reviewOf(workspace, angle.contactId, angle.runId),
    pagesOf(db, member.workspaceId, angle.claims),
  ]);
  const email = emailOf(angle, contact, company);
  return {
    contactId: angle.contactId,
    companyId: angle.companyId,
    runId: angle.runId,
    personaId: angle.personaId,
    personaVersion: angle.personaVersion,
    personaName: persona?.name ?? null,
    status: angle.status,
    flagReason: angle.reason,
    failedChecks: angle.failedChecks,
    attemptChecks: angle.attemptChecks ?? [],
    company: {
      name: company?.name ?? company?.domain ?? angle.companyId,
      domain: company?.domain ?? null,
      brief: brief?.brief ?? null,
    },
    fit:
      fit === undefined
        ? null
        : { score: fit.score, threshold: fit.threshold, reason: fit.reason, status: fit.status },
    contact: {
      name: contact?.name ?? null,
      title: contact?.title ?? null,
      timeZone: contact?.timeZone ?? null,
      email: addressOf(emails[0]),
    },
    useCase: angle.useCase,
    pain: angle.pain,
    writtenAt: angle.writtenAt,
    aiSlots: aiSlotsOf(angle),
    slots: slotTextsOf(angle),
    edit:
      angle.editedAt === null || angle.editedBy === null
        ? null
        : { by: angle.editedBy, byAgent: angle.editedByAgent === true, at: angle.editedAt },
    email,
    claims: claimsView(claimsIn(angle, email), pages),
    review: review === null ? null : decisionOf(review),
  };
}

export type ReviewDetail = Awaited<ReturnType<typeof reviewDetail>>;
