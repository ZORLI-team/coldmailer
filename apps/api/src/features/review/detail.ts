/**
 * One contact's angle as the review screen shows it (F-041): the first
 * email with its numbered claims, each claim's stored snippets and the page
 * (or offer) they come from, the use case and pain, the checks a flagged
 * angle failed, the company's fit and brief, the contact's checked address,
 * why that would be refused (CR-240), and the decision once one is made. Someone with emails for
 * two personas has one for each run (CR-222); without sight of its persona, it does not exist.
 */
import { AppError } from "@ce/core/errors";
import { FIRST_EMAIL_REASONS, FOLLOW_UP_SLOTS, type FirstEmailReason } from "@ce/core/tasks";
import { renderTemplate, slotsOf } from "@ce/core/templates";
import type { Logger } from "@ce/core/logger";
import type { AngleClaim, Database } from "@ce/db";
import type { EventRuntime } from "../../events/runtime.ts";
import { evidenceOf } from "../../workflows/research/store.ts";
import { flat } from "../drafting/check/text.ts";
import { dataValuesOf, type AngleRow } from "../angles/index.ts";
import { contactSettingsOf, knownRefusal } from "../contacts/index.ts";
import { findPersona } from "../personas/store.ts";
import type { PersonaViewer } from "../personas/visible.ts";
import {
  followUpSlotsOf,
  laterEmails,
  wordingFor,
  worded,
  type LaterEmail,
  type Wording,
} from "./as-sent.ts";
import { REVIEW_ERRORS } from "./errors.ts";
import { REJECT_REASONS, type RejectReason } from "./events.ts";
import { addressOf, visiblePersonaIds } from "./queue.ts";
import {
  briefsOf,
  companiesById,
  contactsById,
  emailsOfContacts,
  fitsOf,
  angleToShow,
  reviewOf,
  type CompanyRow,
  type ContactRow,
  type ReviewRow,
} from "./store.ts";
import { skippedSince } from "./written-again.ts";

/** `<company>/research/<run>/evidence/<rank>`, as research stores evidence ids. */
const EVIDENCE_ID = /^(co_[0-9A-Z]+)\/research\/(\d+)\/evidence\/(\d+)$/;

/** The AI slots of the angle's first email, in the order the email uses them, then its follow-ups'. */
export function aiSlotsOf(
  angle: Pick<AngleRow, "template" | "slots" | "editedSlots">,
  asked: readonly string[] = [],
): string[] {
  const names = [angle.template.subject, angle.template.body].flatMap((text) =>
    slotsOf(text)
      .filter((slot) => slot.kind === "ai")
      .map((slot) => slot.name),
  );
  const texts = slotTextsOf(angle);
  const later = FOLLOW_UP_SLOTS.filter(
    (name) =>
      (angle.template.followUps ?? []).includes(name) ||
      asked.includes(name) ||
      texts[name] !== undefined,
  );
  return [...new Set([...names, ...later])];
}

/** The text of each AI slot as it stands: the edit saved before a decision, else as written. */
export function slotTextsOf(
  angle: Pick<AngleRow, "slots" | "editedSlots">,
): Readonly<Record<string, string>> {
  return angle.editedSlots ?? angle.slots;
}

interface Shown {
  readonly subject: string;
  readonly body: string;
}

/**
 * The first email as it stands: worded by the campaign that sends it, which
 * may use its own words and only some of the slots (CR-186), else as it was
 * written. An edited one is rendered from its slots.
 */
function emailsOf(
  angle: AngleRow,
  contact: ContactRow | undefined,
  company: CompanyRow | undefined,
  wording: Wording | null,
): { own: Shown | null; shown: Shown | null; otherSubjects: string[]; later: LaterEmail[] } {
  const values = {
    ai: slotTextsOf(angle),
    data: dataValuesOf({
      contact: { name: contact?.name ?? null, firstName: contact?.firstName ?? null },
      company: { name: company?.name ?? null, domain: company?.domain ?? "" },
    }),
  };
  if (angle.editedSlots === null && (angle.subject === null || angle.body === null))
    return { own: null, shown: null, otherSubjects: [], later: [] };
  let own = { subject: angle.subject ?? "", body: angle.body ?? "" };
  if (angle.editedSlots !== null) {
    const { subject, text } = renderTemplate(angle.template, values);
    own = { subject, body: text };
  }
  if (wording === null) return { own, shown: own, otherSubjects: [], later: [] };
  const { otherSubjects, ...shown } = worded(wording, values);
  return { own, shown, otherSubjects, later: laterEmails(wording, values) };
}

/** The claims still in the email: an edit, or the campaign's own wording, may leave one out. */
function claimsIn(
  angle: AngleRow,
  { own, shown, later }: Pick<ReturnType<typeof emailsOf>, "own" | "shown" | "later">,
  sent: boolean,
) {
  if (own === null || shown === null) return angle.claims;
  const texts = slotTextsOf(angle);
  const written = FOLLOW_UP_SLOTS.map((name) => texts[name] ?? "");
  const has = (email: Shown, claim: AngleClaim) =>
    flat(
      [
        email.subject,
        email.body,
        ...(email === shown && sent ? later.map(({ body }) => body) : written),
      ].join("\n"),
    ).includes(flat(claim.text));
  // A claim the writer put in other words is in neither, and stays while the email is as written.
  return angle.claims.filter(
    (claim) => has(shown, claim) || (angle.editedSlots === null && !has(own, claim)),
  );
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

const whyNowOf = (given: string | null) =>
  (Object.keys(FIRST_EMAIL_REASONS) as FirstEmailReason[]).find((reason) => reason === given) ??
  null;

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

/** The contact's angle to show, if the member may see its persona; else 404 `review.not_found`. */
export async function reviewableAngle(
  db: Database,
  member: PersonaViewer,
  contactId: string,
  runId?: string,
): Promise<AngleRow> {
  const angle = await angleToShow(db.forWorkspace(member.workspaceId), contactId, runId);
  if (
    angle === null ||
    !(await visiblePersonaIds(db, member, [angle.personaId])).has(angle.personaId)
  )
    throw new AppError(REVIEW_ERRORS.notFound);
  return angle;
}

/**
 * `runId` names the email of someone who has one for each of two personas;
 * `campaignId` the campaign to word it for, else the one an approval would use.
 */
export async function reviewDetail(
  { runtime, logger }: { readonly runtime: EventRuntime; readonly logger: Logger },
  member: PersonaViewer,
  contactId: string,
  { campaignId, runId }: { campaignId?: string | undefined; runId?: string | undefined } = {},
) {
  const { db } = runtime;
  const angle = await reviewableAngle(db, member, contactId, runId);
  const workspace = db.forWorkspace(member.workspaceId);
  const [[company], [contact], emails, [fit], [brief], persona, review, pages, skipped] =
    await Promise.all([
      companiesById(workspace, [angle.companyId]),
      contactsById(workspace, [angle.contactId]),
      emailsOfContacts(workspace, [angle.contactId]),
      fitsOf(workspace, [angle.companyId], angle.personaId),
      briefsOf(workspace, [angle.companyId], angle.personaId),
      findPersona(workspace, angle.personaId),
      reviewOf(workspace, angle.contactId, angle.runId),
      pagesOf(db, member.workspaceId, angle.claims),
      skippedSince(workspace, angle),
    ]);
  const wording = await wordingFor(db, member.workspaceId, angle, {
    campaignId,
    sequenceId: review?.sequenceId ?? null,
  });
  const gate = { runtime, settings: contactSettingsOf(runtime, logger, member.workspaceId) };
  const written = emailsOf(angle, contact, company, wording);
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
      refusal: await knownRefusal(gate, member.workspaceId, contact?.email ?? null),
    },
    useCase: angle.useCase,
    pain: angle.pain,
    whyNow: whyNowOf(angle.whyNow),
    doubt: angle.doubt,
    writtenAt: angle.writtenAt,
    aiSlots: aiSlotsOf(angle, wording === null ? [] : followUpSlotsOf(wording)),
    slots: slotTextsOf(angle),
    edit:
      angle.editedAt === null || angle.editedBy === null
        ? null
        : { by: angle.editedBy, byAgent: angle.editedByAgent === true, at: angle.editedAt },
    email: written.shown,
    followUps: written.later,
    sentBy:
      wording === null
        ? null
        : {
            campaignId: wording.campaign.id,
            name: wording.campaign.name,
            otherSubjects: written.otherSubjects,
          },
    claims: claimsView(claimsIn(angle, written, wording !== null), pages),
    skipped,
    review: review === null ? null : decisionOf(review),
  };
}

export type ReviewDetail = Awaited<ReturnType<typeof reviewDetail>>;
