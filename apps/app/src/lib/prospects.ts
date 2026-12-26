/**
 * The names of the contacts and companies in a list, and the campaign
 * holding each company (CR-057): rows carry only ids. The API answers
 * CAMPAIGNS_PAGE_SIZE of each at a time, so a long list asks once for each
 * part of it, and what was read stays while more comes (CR-237).
 */
import { apiQueryKey, useApiClient, type Schemas } from "@ce/client";
import { CAMPAIGNS_PAGE_SIZE } from "@ce/core/constants";
import { useQueries, type UseQueryResult } from "@tanstack/react-query";
import { useWorkspaceChosen } from "./workspace-chosen.ts";

interface Row {
  readonly contactId: string | null;
  readonly companyId: string | null;
}

/** The ids in the order of the list, a part at a time; each part sorted, so its address stays. */
function partsOf(rows: readonly Row[], pick: (row: Row) => string | null): string[] {
  const ids = [...new Set(rows.map(pick).filter((id) => id !== null))];
  return Array.from({ length: Math.ceil(ids.length / CAMPAIGNS_PAGE_SIZE) }, (_, at) =>
    ids
      .slice(at * CAMPAIGNS_PAGE_SIZE, (at + 1) * CAMPAIGNS_PAGE_SIZE)
      .sort()
      .join(","),
  );
}

function together(parts: UseQueryResult<Schemas.ProspectDirectory>[]) {
  const read = parts.flatMap(({ data }) => data ?? []);
  return {
    data:
      read.length === 0
        ? undefined
        : {
            contacts: read.flatMap(({ contacts }) => contacts),
            companies: read.flatMap(({ companies }) => companies),
          },
  };
}

export function useProspects(rows: readonly Row[]) {
  const client = useApiClient();
  const chosen = useWorkspaceChosen();
  const contacts = partsOf(rows, ({ contactId }) => contactId);
  const companies = partsOf(rows, ({ companyId }) => companyId);
  const queries = Array.from({ length: Math.max(contacts.length, companies.length) }, (_, at) => {
    const input = { query: { contactIds: contacts[at] ?? "", companyIds: companies[at] ?? "" } };
    return {
      queryKey: apiQueryKey("getProspectDirectory", input),
      queryFn: () => client.call("getProspectDirectory", input),
      enabled: chosen,
    };
  });
  return useQueries({ queries, combine: together });
}
