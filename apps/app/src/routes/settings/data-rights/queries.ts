/**
 * The data rights' data (F-052, CR-139): the workspace's latest exports
 * (read again every few seconds while one is being written), asking for a
 * new one, downloading a ready one, and deleting a person everywhere.
 */
import { EXPORT_PROGRESS_REFRESH_SECONDS } from "@ce/core/constants";
import { MS_PER_SECOND } from "@ce/core/time";
import {
  useApiClient,
  useDeletePerson,
  useListExports,
  useRequestExport,
  type Schemas,
} from "@ce/client";
import { useQueryClient } from "@tanstack/react-query";
import { useWorkspaceChosen } from "../../../lib/workspace-chosen.ts";

export type DataExport = Schemas.DataExport;
export type DeletedPerson = Schemas.DeletedPerson;

export function useExports() {
  return useListExports(undefined, {
    enabled: useWorkspaceChosen(),
    refetchInterval: (query) =>
      query.state.data?.items.some((item) => item.status === "pending") === true
        ? EXPORT_PROGRESS_REFRESH_SECONDS * MS_PER_SECOND
        : false,
  });
}

export function useAskForExport() {
  const queryClient = useQueryClient();
  return useRequestExport({
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["listExports"] }),
  });
}

/** Downloads one zip of a ready export, by its number, and hands it to the browser to save. */
export function useSaveExport() {
  const client = useApiClient();
  return async (item: DataExport, file: number, fileName: string) => {
    const zip = await client.download("downloadExport", {
      path: { id: item.id },
      query: { file },
    });
    const url = URL.createObjectURL(zip);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
  };
}

export function useForgetPerson() {
  return useDeletePerson();
}
