/** Where everyone stands (CR-204): the counts of each stage, and the people a page at a time. */
import { useApiClient, useCountPlaces, type Schemas } from "@ce/client";
import { useWorkspaceChosen } from "../../lib/workspace-chosen.ts";
import { useEveryPage } from "../../lib/every-page.ts";
import { pageFrom, useNextPages } from "../../lib/next-pages.ts";
import {
  ANY_ATTRIBUTE,
  attributeQueryOf,
  type AttributeChoice,
} from "../attributes/filter-choice.ts";
import type { PersonStage } from "./stages.ts";

export function usePlaceCounts(enabled = true) {
  return useCountPlaces({}, { enabled: useWorkspaceChosen() && enabled });
}

export interface PeopleFilter {
  readonly stage?: PersonStage | undefined;
  readonly companyId?: string | undefined;
  readonly q?: string | undefined;
}

export function usePeoplePages(filter: PeopleFilter, saved: AttributeChoice = ANY_ATTRIBUTE) {
  const client = useApiClient();
  const detail = attributeQueryOf(saved);
  return useNextPages<Schemas.PersonPlace>(
    ["listPeople", filter.stage, filter.companyId, filter.q, detail],
    (cursor) => client.call("listPeople", { query: { ...filter, ...detail, ...pageFrom(cursor) } }),
  );
}

/** Where each person of one company stands, by the contact's id. */
export function usePeopleAt(companyId: string): ReadonlyMap<string, Schemas.PersonPlace> {
  const client = useApiClient();
  const { data } = useEveryPage<Schemas.PersonPlace>(["listPeople", companyId], true, (cursor) =>
    client.call("listPeople", { query: { companyId, ...pageFrom(cursor) } }),
  );
  return new Map(data?.items.map((person) => [person.id, person]));
}
