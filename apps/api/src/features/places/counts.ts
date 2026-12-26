/**
 * How many people and companies are at each stage (CR-204). Every stage is
 * named, also the empty ones, and together they are everybody: the people as
 * the list of people has them, the companies that are not archived.
 */
import {
  COMPANY_STAGES,
  PERSON_STAGES,
  stageCounts,
  type CompanyStage,
  type PersonStage,
} from "@ce/core/places";
import {
  companies,
  companyPlace,
  contacts,
  countAll,
  enrollments,
  inJsonList,
  isNotNull,
  isNull,
  type Database,
  type ScopedRepository,
} from "@ce/db";
import { freshPlaces } from "./refresh.ts";

export interface PlaceCounts {
  readonly people: Record<PersonStage, number>;
  readonly companies: Record<CompanyStage, number>;
}

export async function placeCounts(db: Database, workspaceId: string): Promise<PlaceCounts> {
  await freshPlaces(db, workspaceId);
  const workspace = db.forWorkspace(workspaceId);
  const [known, strangers, firms] = await Promise.all([
    workspace.aggregate(
      contacts,
      { stage: contacts.stage, count: countAll },
      { groupBy: [contacts.stage] },
    ),
    workspace.aggregate(
      enrollments,
      { stage: enrollments.stage, count: countAll },
      { where: isNotNull(enrollments.stage), groupBy: [enrollments.stage] },
    ),
    workspace.aggregate(
      companies,
      { stage: companies.stage, count: countAll },
      { where: isNull(companies.archivedAt), groupBy: [companies.stage] },
    ),
  ]);
  return {
    people: stageCounts(PERSON_STAGES, [...known, ...strangers]),
    companies: stageCounts(COMPANY_STAGES, firms),
  };
}

/** Where each of these companies stands, as `<stage>:<reason>`. */
export async function placesOfCompanies(
  workspace: ScopedRepository,
  ids: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  if (ids.length === 0) return new Map();
  const place = companyPlace();
  const rows = await workspace.aggregate(
    companies,
    { id: companies.id, place },
    { where: inJsonList(companies.id, ids), groupBy: [companies.id] },
  );
  return new Map(rows.map((row) => [row.id, row.place]));
}
