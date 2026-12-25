/**
 * Find companies' data (CR-195): the built-in list and its countries, a
 * country's kinds of business and regions, a page of a search, and adding
 * what was picked, which is an import like any other.
 */
import {
  useGetCompanyDirectory,
  useGetCompanyDirectoryCountry,
  useSearchCompanyDirectory,
  type Schemas,
} from "@ce/client";
import { useWorkspaceChosen } from "../../../lib/workspace-chosen.ts";

export type Country = Schemas.CompanyDirectoryCountry;
export type Found = Schemas.CompanyDirectoryResults["items"][number];

export interface Search {
  readonly country: string;
  readonly kind: string;
  /** "" for the whole country. */
  readonly region: string;
  readonly town: string;
}

export function useDirectory() {
  return useGetCompanyDirectory({}, { enabled: useWorkspaceChosen() });
}

export function useDirectoryCountry(country: string) {
  const enabled = useWorkspaceChosen() && country !== "";
  return useGetCompanyDirectoryCountry({ path: { country } }, { enabled });
}

export function useFoundPage({ country, kind, region, town }: Search, cursor: string | null) {
  return useSearchCompanyDirectory(
    {
      path: { country },
      query: {
        kind: [kind],
        ...(region === "" ? {} : { region }),
        ...(town === "" ? {} : { town }),
        ...(cursor === null ? {} : { cursor }),
      },
    },
    { enabled: useWorkspaceChosen() },
  );
}
