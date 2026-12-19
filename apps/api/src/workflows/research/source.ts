/**
 * The company layer of reply drafts (layer 5 of docs/REFERENCE.md, Drafting
 * context; CR-054): the company's brief from its last saved research run
 * (for whichever persona) and
 * that run's evidence, best first, so a draft can cite it (E labels) and the
 * checker can match each claim about the prospect. Each item's id names the
 * company, the run and the snippet's rank: `<company>/research/<run>/evidence/<rank>`.
 * Defined with `draftingSources.define("company", "research", researchSource)`
 * from the handler registry, which loads wherever drafts are written.
 */
import { companies, eq, type ScopedRepository } from "@ce/db";
import type { SourceAnswers, SourceRequest } from "../../features/drafting/index.ts";
import { evidenceOf, latestSavedBrief } from "./store.ts";

type CompanyAnswer = SourceAnswers["company"];

/** The id a draft cites one snippet by. */
export function evidenceId(companyId: string, run: number, rank: number): string {
  return `${companyId}/research/${String(run)}/evidence/${String(rank)}`;
}

/** The company's researched brief and evidence, or null before any run saved one. */
export async function companyLayer(
  repository: ScopedRepository,
  companyId: string,
): Promise<CompanyAnswer | null> {
  const brief = await latestSavedBrief(repository, companyId);
  if (brief?.savedRun === null || brief?.savedRun === undefined) return null;
  const [company] = await repository.select(companies, {
    where: eq(companies.id, companyId),
    limit: 1,
  });
  const rows = await evidenceOf(repository, companyId, brief.savedRun);
  return {
    name: company?.name ?? company?.domain ?? companyId,
    brief: brief.brief,
    evidence: rows.map((row) => ({
      id: evidenceId(companyId, row.run, row.rank),
      quote: row.snippet,
      url: row.sourceUrl,
      title: row.pageTitle,
    })),
  };
}

/** The drafting source of the company layer, through the request's scoped repository. */
export function researchSource(request: SourceRequest): Promise<CompanyAnswer | null> {
  if (request.companyId === null) return Promise.resolve(null);
  return companyLayer(request.repository, request.companyId);
}
