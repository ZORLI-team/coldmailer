/**
 * Improving a first email before anyone decides on it (CR-163): new text
 * for some of its AI slots, kept on the angle beside what was written.
 * Nothing is approved or sent: the review list shows the new text, and a
 * person approves it, or rejects the angle, as before.
 *
 * The text is held to the checks that code can make of any text: every
 * slot known and filled, the first-email lint, and no figure that is in
 * none of the stored sources, so an agent cannot add an invented number to
 * an email a person then approves at a glance. A person may still write
 * what they know as they approve. Setting every slot back to what was
 * written
 * text takes the edit away.
 */
import { AppError } from "@ce/core/errors";
import { FOLLOW_UP_MAX_WORDS } from "@ce/core/constants";
import { isFollowUpSlot } from "@ce/core/tasks";
import { assertFirstEmailLint, renderTemplate, type RenderedText } from "@ce/core/templates";
import { and, angles, eq, isNull, type ScopedRepository } from "@ce/db";
import { briefsOf, evidenceOf } from "../../workflows/research/store.ts";
import {
  dataValuesOf,
  offerContext,
  unsupportedFigures,
  type AngleContext,
  type AngleRow,
} from "../angles/index.ts";
import { attributesLayerOf } from "../attributes/index.ts";
import type { PersonaViewer } from "../personas/visible.ts";
import { sendingPolicy } from "../send/index.ts";
import { decidableAngle } from "./approve.ts";
import { aiSlotsOf, reviewDetail, slotTextsOf } from "./detail.ts";
import { REVIEW_ERRORS } from "./errors.ts";
import type { DecisionContext } from "./reject.ts";
import { companiesById, contactsById } from "./store.ts";

export interface EmailEdit {
  readonly contactId: string;
  readonly runId: string;
  /** New texts by slot name; a slot left out keeps its text. */
  readonly slots: Readonly<Record<string, string>>;
  readonly byAgent: boolean;
  /** The `edit.at` and `writtenAt` of the email that was read; left out, not looked at (CR-222). */
  readonly editedAt?: number | null | undefined;
  readonly writtenAt?: number | undefined;
}

/** What a figure in the email may come from: the run's evidence, the offer, the account's values. */
async function sourcesOf(
  workspace: ScopedRepository,
  member: PersonaViewer,
  angle: AngleRow,
  data: AngleContext["data"],
): Promise<Pick<AngleContext, "evidence" | "offer" | "data" | "attributes">> {
  const [briefs, offer, attributes] = await Promise.all([
    briefsOf(workspace, angle.companyId),
    offerContext(workspace, angle.offerId),
    attributesLayerOf(workspace, {
      companyId: angle.companyId,
      contactId: angle.contactId,
      memberId: member.userId,
    }),
  ]);
  const run = briefs.find((brief) => brief.runId === angle.runId)?.run;
  const rows = run === undefined ? [] : await evidenceOf(workspace, angle.companyId, run);
  const quoted = angle.claims.flatMap((claim) => claim.sources.map((source) => source.quote));
  // A ready email passed this check when it was written, so its own figures may stay.
  const written = angle.status === "ready" ? Object.values(angle.slots) : [];
  return {
    evidence: [
      ...rows.flatMap(({ snippet, happenedOn }) => [
        snippet,
        (happenedOn ?? "").replaceAll("-", " "),
      ]),
      ...quoted,
      ...written,
    ].map((text, at) => ({
      label: `E${String(at + 1)}`,
      id: "",
      text,
      url: null,
      title: null,
    })),
    offer: offer?.context ?? null,
    data,
    attributes,
  };
}

function editedTexts(angle: AngleRow, changes: Readonly<Record<string, string>>) {
  const names = aiSlotsOf(angle, Object.keys(changes).filter(isFollowUpSlot));
  const unknown = Object.keys(changes).filter((name) => !names.includes(name));
  if (unknown.length > 0)
    throw new AppError(REVIEW_ERRORS.slotUnknown, { details: { unknown, slots: names } });
  const current = slotTextsOf(angle);
  return Object.fromEntries(
    names.map((name) => [name, (changes[name] ?? current[name] ?? "").trim()]),
  );
}

export async function editFirstEmail(
  context: DecisionContext,
  member: PersonaViewer,
  input: EmailEdit,
) {
  const { runtime, logger } = context;
  const angle = await decidableAngle(context, member, input.contactId, input.runId);
  if (
    angle.editedAt !== (input.editedAt === undefined ? angle.editedAt : input.editedAt) ||
    angle.writtenAt !== (input.writtenAt ?? angle.writtenAt)
  )
    throw new AppError(REVIEW_ERRORS.emailChanged);
  const workspace = runtime.db.forWorkspace(member.workspaceId);
  const slots = editedTexts(angle, input.slots);
  const [[contact], [company]] = await Promise.all([
    contactsById(workspace, [angle.contactId]),
    companiesById(workspace, [angle.companyId]),
  ]);
  const data = dataValuesOf({
    contact: { name: contact?.name ?? null, firstName: contact?.firstName ?? null },
    company: { name: company?.name ?? null, domain: company?.domain ?? "" },
  });
  // Refuses an empty slot (`template.slot_empty`) and an email over the limits (`template.lint_failed`).
  const email: RenderedText = renderTemplate(angle.template, { data, ai: slots });
  const { lint } = await sendingPolicy(runtime, logger, member.workspaceId);
  assertFirstEmailLint(email.text, lint);
  const followUps = Object.keys(slots)
    .filter(isFollowUpSlot)
    .map((name) => {
      const { text } = renderTemplate({ subject: "", body: `{{ai:${name}}}` }, { data, ai: slots });
      assertFirstEmailLint(text, { ...lint, maxWords: FOLLOW_UP_MAX_WORDS });
      return text;
    });
  const figures = unsupportedFigures(
    await sourcesOf(workspace, member, angle, data),
    [email.subject, email.text, ...followUps].join("\n"),
  );
  if (figures.length > 0)
    throw new AppError(REVIEW_ERRORS.figureUnsupported, { details: { figures } });

  const changed = Object.entries(slots).some(
    ([name, text]) => text !== (angle.slots[name] ?? "").trim(),
  );
  const saved = await workspace.update(
    angles,
    changed
      ? {
          editedSlots: slots,
          editedBy: member.userId,
          editedByAgent: input.byAgent,
          editedAt: Math.max(runtime.now(), (angle.editedAt ?? 0) + 1),
        }
      : { editedSlots: null, editedBy: null, editedByAgent: null, editedAt: null },
    and(
      eq(angles.contactId, angle.contactId),
      eq(angles.runId, angle.runId),
      // Another edit, or a new text, since this one was read is not written over.
      eq(angles.writtenAt, angle.writtenAt),
      angle.editedAt === null ? isNull(angles.editedAt) : eq(angles.editedAt, angle.editedAt),
    ),
  );
  if (saved.length === 0) throw new AppError(REVIEW_ERRORS.emailChanged);
  logger.info("first email edited", { contactId: angle.contactId, byAgent: input.byAgent });
  return await reviewDetail(runtime.db, member, angle.contactId, {
    now: runtime.now(),
    runId: angle.runId,
  });
}
