/**
 * A page of everyone the workspace knows and where each stands (CR-204): the
 * people at its companies, newest first, then those someone enrolled by
 * address alone. Two queries, so the list offers no order of its own.
 */
import { z } from "@hono/zod-openapi";
import { PEOPLE_PAGE_SIZE } from "@ce/core/constants";
import { ID_BODY_PATTERN } from "@ce/core/ids";
import type { PersonStage } from "@ce/core/places";
import {
  and,
  companies,
  contacts,
  containsAny,
  desc,
  enrolledPlace,
  enrolledStranger,
  enrollments,
  eq,
  lt,
  or,
  personPlace,
  placeIsAt,
  type ScopedRepository,
  type SQL,
} from "@ce/db";
import { afterValue, byCreation, defineList, type ListRead } from "../../http/lists/index.ts";

export interface PeopleQuery {
  /** Only people at any of these stages. */
  readonly stages?: readonly PersonStage[] | undefined;
  readonly companyId?: string | undefined;
  /** Part of a name, address or company. */
  readonly search?: string | undefined;
}

/** Everyone, newest first; the id is `ct_`, or `enr_` for someone enrolled by address. */
export const PEOPLE = defineList({
  sorts: byCreation(contacts.id),
  defaultSort: "-createdAt",
  filters: {},
  pageSize: PEOPLE_PAGE_SIZE,
  legacy: afterValue("before", z.string().regex(new RegExp(`^(ct|enr)_${ID_BODY_PATTERN}$`))),
});

/** Those after the id `before`, `limit` at most. */
interface Part {
  readonly before: string | undefined;
  readonly limit: number;
}

export interface Placed {
  readonly id: string;
  readonly place: string;
}

const STRANGER = "enr_";

const atAnyOf = (place: SQL<string>, stages: readonly PersonStage[] | undefined) =>
  stages === undefined ? undefined : or(...stages.map((stage) => placeIsAt(place, stage)));

async function contactPage(
  workspace: ScopedRepository,
  { stages, companyId, search }: PeopleQuery,
  { before, limit }: Part,
): Promise<Placed[]> {
  const place = personPlace();
  return await workspace.aggregate(
    contacts,
    { id: contacts.id, place },
    {
      where: and(
        before === undefined ? undefined : lt(contacts.id, before),
        companyId === undefined ? undefined : eq(contacts.companyId, companyId),
        search === undefined
          ? undefined
          : or(
              containsAny(contacts.name, [search]),
              containsAny(contacts.email, [search]),
              workspace.exists(
                companies,
                and(
                  eq(companies.id, contacts.companyId),
                  or(
                    containsAny(companies.name, [search]),
                    containsAny(companies.domain, [search]),
                  ),
                ),
              ),
            ),
        atAnyOf(place, stages),
      ),
      groupBy: [contacts.id],
      orderBy: [desc(contacts.id)],
      limit,
    },
  );
}

async function strangerPage(
  workspace: ScopedRepository,
  { stages, search }: PeopleQuery,
  { before, limit }: Part,
): Promise<Placed[]> {
  const place = enrolledPlace();
  return await workspace.aggregate(
    enrollments,
    { id: enrollments.id, place },
    {
      where: and(
        enrolledStranger(),
        before === undefined ? undefined : lt(enrollments.id, before),
        search === undefined
          ? undefined
          : or(containsAny(enrollments.name, [search]), containsAny(enrollments.address, [search])),
        atAnyOf(place, stages),
      ),
      groupBy: [enrollments.id],
      orderBy: [desc(enrollments.id)],
      limit,
    },
  );
}

export async function placedPage(
  workspace: ScopedRepository,
  query: PeopleQuery,
  { position, limit }: Pick<ListRead, "position" | "limit">,
): Promise<Placed[]> {
  const before = position === null ? undefined : String(position[0]);
  const strangersOnly = before?.startsWith(STRANGER) === true;
  const known = strangersOnly ? [] : await contactPage(workspace, query, { before, limit });
  // Someone enrolled by address alone is at no company.
  if (known.length === limit || query.companyId !== undefined) return known;
  const strangers = await strangerPage(workspace, query, {
    before: strangersOnly ? before : undefined,
    limit: limit - known.length,
  });
  return [...known, ...strangers];
}
