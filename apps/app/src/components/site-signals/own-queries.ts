/**
 * The site signals the workspace defined for its own product (CR-180): the
 * list personas and the companies filter pick from, and the changes people
 * make to it, which refresh the companies they are looked for at.
 */
import {
  useArchiveSiteSignal,
  useCheckSiteSignal,
  useCreateSiteSignal,
  useListSiteSignals,
  useTrySiteSignal,
  useUpdateSiteSignal,
  type Schemas,
} from "@ce/client";
import { useQueryClient } from "@tanstack/react-query";
import { useWorkspaceChosen } from "../../lib/workspace-chosen.ts";
import { signalLabel } from "./labels.ts";

export type OwnSignal = Schemas.OwnSiteSignal;

export function useOwnSignals() {
  return useListSiteSignals({}, { enabled: useWorkspaceChosen() });
}

/** The words of any signal: the catalog's label, or the name a person gave their own. */
export function useSignalLabel(): (code: string) => string {
  const own = useOwnSignals().data?.items ?? [];
  return (code) => own.find((each) => each.id === code)?.name ?? signalLabel(code);
}

export function useOwnSignalChanges() {
  const queryClient = useQueryClient();
  const onSuccess = () =>
    Promise.all(
      ["listSiteSignals", "listCompanies", "getCompany"].map((key) =>
        queryClient.invalidateQueries({ queryKey: [key] }),
      ),
    );
  return {
    create: useCreateSiteSignal({ onSuccess }),
    update: useUpdateSiteSignal({ onSuccess }),
    archive: useArchiveSiteSignal({ onSuccess }),
    check: useCheckSiteSignal({ onSuccess }),
    tryOut: useTrySiteSignal(),
  };
}
export type OwnSignalChanges = ReturnType<typeof useOwnSignalChanges>;
