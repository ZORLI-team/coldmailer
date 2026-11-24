/**
 * The company screens' data (F-036): the workspace's companies a page at a
 * time, one company with its people, and the two steps of an import
 * (preview, then import), which refresh the companies once an import lands.
 */
import {
  useGetCompany,
  useListCompanies,
  usePreviewImport,
  useRunImport,
  type Schemas,
} from "@ce/client";
import { useSaaSWorkspaces } from "@buildbase/sdk/react";
import { useQueryClient } from "@tanstack/react-query";

export type CompanySummary = Schemas.CompanySummary;
export type Company = Schemas.Company;
export type ImportInput = Schemas.ImportInput;
export type ImportPreview = Schemas.ImportPreview;
export type ImportResult = Schemas.Import;
export type ImportSkip = Schemas.ImportSkip;
export type ImportMapping = Schemas.ImportMapping;
export type ImportField = keyof ImportMapping;

function useWorkspaceChosen(): boolean {
  return useSaaSWorkspaces().currentWorkspace !== null;
}

/** One page of companies: the first, or the one after `before`. */
export function useCompanyPage(before: string | null, enabled = true, archived = false) {
  const chosen = useWorkspaceChosen();
  return useListCompanies(
    {
      query: {
        ...(before === null ? {} : { before }),
        ...(archived ? { archived: "true" as const } : {}),
      },
    },
    { enabled: chosen && enabled },
  );
}

export function useCompany(id: string) {
  return useGetCompany({ path: { id } }, { enabled: useWorkspaceChosen() });
}

export function useImportSteps() {
  const queryClient = useQueryClient();
  return {
    preview: usePreviewImport(),
    run: useRunImport({
      onSuccess: () =>
        Promise.all(
          ["listCompanies", "listImports"].map((key) =>
            queryClient.invalidateQueries({ queryKey: [key] }),
          ),
        ),
    }),
  };
}
