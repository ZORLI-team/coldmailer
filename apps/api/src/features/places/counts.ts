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
  enrolledPlace,
  enrolledStranger,
  enrollments,
  inJsonList,
  isNull,
  personPlace,
  type ScopedRepository,
} from "@ce/db";

export interface PlaceCounts {
  readonly people: Record<PersonStage, number>;
  readonly companies: Record<CompanyStage, number>;
}

export async function placeCounts(workspace: ScopedRepository): Promise<PlaceCounts> {
  const [person, stranger, company] = [personPlace(), enrolledPlace(), companyPlace()];
  const [known, strangers, firms] = await Promise.all([
    workspace.aggregate(contacts, { place: person, count: countAll }, { groupBy: [person] }),
    workspace.aggregate(
      enrollments,
      { place: stranger, count: countAll },
      { where: enrolledStranger(), groupBy: [stranger] },
    ),
    workspace.aggregate(
      companies,
      { place: company, count: countAll },
      { where: isNull(companies.archivedAt), groupBy: [company] },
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
