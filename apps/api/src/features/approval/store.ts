/**
 * Reading drafts, their versions and approvals for approval (F-030). A
 * version a person wrote (an edit) is stored like a drafted one, with
 * `provider` and `model` set to PERSON_WRITER, so the newest version the
 * model wrote is the newest whose provider is not PERSON_WRITER.
 */
import { AppError } from "@ce/core/errors";
import {
  and,
  desc,
  draftApprovals,
  draftVersions,
  drafts,
  eq,
  inArray,
  lte,
  ne,
  type Row,
  type ScopedRepository,
} from "@ce/db";
import { DRAFTING_ERRORS } from "../drafting/index.ts";

export type DraftRow = Row<typeof drafts>;
export type VersionRow = Row<typeof draftVersions>;
export type ApprovalRow = Row<typeof draftApprovals>;

/** `provider` and `model` of a version a person wrote. */
export const PERSON_WRITER = "person";
/** `prompt_version` of a version a person wrote. */
export const PERSON_EDIT = "edit";

export const LIVE_STATES = Object.freeze(["pending", "released"] as const);

export async function findDraft(repository: ScopedRepository, draftId: string): Promise<DraftRow> {
  const [row] = await repository.select(drafts, { where: eq(drafts.id, draftId), limit: 1 });
  if (row === undefined)
    throw new AppError(DRAFTING_ERRORS.draftNotFound, { details: { draftId } });
  return row;
}

export async function versionOf(
  repository: ScopedRepository,
  draftId: string,
  version: number,
): Promise<VersionRow | null> {
  const [row] = await repository.select(draftVersions, {
    where: and(eq(draftVersions.draftId, draftId), eq(draftVersions.version, version)),
    limit: 1,
  });
  return row ?? null;
}

/** The newest version a person did not write, at or before `upTo`, or null. */
export async function draftedVersion(
  repository: ScopedRepository,
  draftId: string,
  upTo: number,
): Promise<VersionRow | null> {
  const [row] = await repository.select(draftVersions, {
    where: and(
      eq(draftVersions.draftId, draftId),
      lte(draftVersions.version, upTo),
      ne(draftVersions.provider, PERSON_WRITER),
    ),
    orderBy: [desc(draftVersions.version)],
    limit: 1,
  });
  return row ?? null;
}

export async function findApproval(
  repository: ScopedRepository,
  approvalId: string,
): Promise<ApprovalRow | null> {
  const [row] = await repository.select(draftApprovals, {
    where: eq(draftApprovals.id, approvalId),
    limit: 1,
  });
  return row ?? null;
}

/** The draft's pending or released approval, or null. */
export async function liveApproval(
  repository: ScopedRepository,
  draftId: string,
): Promise<ApprovalRow | null> {
  const [row] = await repository.select(draftApprovals, {
    where: and(
      eq(draftApprovals.draftId, draftId),
      inArray(draftApprovals.state, [...LIVE_STATES]),
    ),
    limit: 1,
  });
  return row ?? null;
}

/** The draft's newest approval, or null. */
export async function latestApproval(
  repository: ScopedRepository,
  draftId: string,
): Promise<ApprovalRow | null> {
  const [row] = await repository.select(draftApprovals, {
    where: eq(draftApprovals.draftId, draftId),
    orderBy: [desc(draftApprovals.approvedAt), desc(draftApprovals.id)],
    limit: 1,
  });
  return row ?? null;
}
