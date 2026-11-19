/**
 * The sequence template library's data (F-035, CR-070): the sequence
 * templates every workspace may start from, one industry's playbook or all
 * of them, read while the picker is open (the last list stays while
 * another industry loads); and starting one, which
 * copies it into the workspace as a new sequence at version 1.
 */
import { useListLibrarySequences, useStartLibrarySequence, type Schemas } from "@ce/client";
import { useSaaSWorkspaces } from "@buildbase/sdk/react";
import { keepPreviousData, useQueryClient } from "@tanstack/react-query";

export type SequenceTemplate = Schemas.SequenceTemplate;

export function useSequenceTemplates(industry: string | null) {
  const chosen = useSaaSWorkspaces().currentWorkspace !== null;
  return useListLibrarySequences(
    { query: industry === null ? {} : { industry } },
    { enabled: chosen, placeholderData: keepPreviousData },
  );
}

export function useStartSequenceTemplate() {
  const queryClient = useQueryClient();
  return useStartLibrarySequence({
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["listSequences"] }),
  });
}
