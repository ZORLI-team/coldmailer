/**
 * What can be archived (CR-123, FLOW-9): offers, personas, sequences and
 * companies. For each: its table, the error a missing one answers, who may
 * see it, and what keeps it in use (the routes name the permission that
 * edits it, which archiving needs too). An item in use is never archived: a campaign that
 * is not archived (draft, running or paused) and uses it, a running or
 * waiting enrolment in a sequence or at a company, or a company a campaign
 * holds.
 */
import { AppError, type ErrorCode } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import {
  and,
  campaigns,
  companies,
  companyClaims,
  enrollments,
  eq,
  inArray,
  ne,
  offers,
  personas,
  sequences,
  type Database,
  type ScopedTable,
  type SelectOptions,
} from "@ce/db";
import { IMPORT_ERRORS } from "../import/errors.ts";
import { OFFER_ERRORS } from "../offers/errors.ts";
import { PERSONA_ERRORS } from "../personas/errors.ts";
import { visibleScope } from "../personas/visible.ts";
import { SEQUENCE_ERRORS } from "../sequences/errors.ts";
import { LIVE_STATUSES } from "../sequences/store.ts";

export const ARCHIVABLE_KINDS = Object.freeze(["offer", "persona", "sequence", "company"] as const);
export type ArchivableKind = (typeof ARCHIVABLE_KINDS)[number];

/** Why an item may not be archived now. */
export type InUse = "campaign" | "enrollments";

export interface Member {
  readonly workspaceId: Id<"ws">;
  readonly userId: string;
}

export interface KindDefinition {
  readonly table: typeof offers | typeof personas | typeof sequences | typeof companies;
  readonly notFound: ErrorCode;
  /** Throws `notFound` when the member may not see the item (a persona is its owner's until shared). */
  readonly assertVisible?: (db: Database, member: Member, id: string) => Promise<void>;
  readonly inUse: (db: Database, workspaceId: Id<"ws">, id: string) => Promise<InUse | null>;
}

const OPEN_CAMPAIGN = ne(campaigns.status, "archived");

type Column = Parameters<typeof eq>[0];

async function any(
  db: Database,
  workspaceId: Id<"ws">,
  table: ScopedTable,
  where: SelectOptions["where"],
) {
  const rows = await db.forWorkspace(workspaceId).select(table, { where, limit: 1 });
  return rows.length > 0;
}

function usedByCampaign(column: Column) {
  return async (db: Database, workspaceId: Id<"ws">, id: string): Promise<InUse | null> =>
    (await any(db, workspaceId, campaigns, and(eq(column, id), OPEN_CAMPAIGN))) ? "campaign" : null;
}

const liveEnrolments = (column: Column, id: string) =>
  and(eq(column, id), inArray(enrollments.status, LIVE_STATUSES));

export const KINDS: Readonly<Record<ArchivableKind, KindDefinition>> = Object.freeze({
  offer: {
    table: offers,
    notFound: OFFER_ERRORS.notFound,
    inUse: usedByCampaign(campaigns.offerId),
  },
  persona: {
    table: personas,
    notFound: PERSONA_ERRORS.notFound,
    assertVisible: async (db, member, id) => {
      await visibleScope(db, member, id);
    },
    inUse: usedByCampaign(campaigns.personaId),
  },
  sequence: {
    table: sequences,
    notFound: SEQUENCE_ERRORS.notFound,
    inUse: async (db, workspaceId, id) =>
      (await usedByCampaign(campaigns.sequenceId)(db, workspaceId, id)) ??
      ((await any(db, workspaceId, enrollments, liveEnrolments(enrollments.sequenceId, id)))
        ? "enrollments"
        : null),
  },
  company: {
    table: companies,
    notFound: IMPORT_ERRORS.companyNotFound,
    inUse: async (db, workspaceId, id) => {
      if (await any(db, workspaceId, companyClaims, eq(companyClaims.companyId, id)))
        return "campaign";
      return (await any(db, workspaceId, enrollments, liveEnrolments(enrollments.companyId, id)))
        ? "enrollments"
        : null;
    },
  },
});

/** Throws the kind's not-found error. */
export function notFound(kind: ArchivableKind): never {
  throw new AppError(KINDS[kind].notFound);
}
