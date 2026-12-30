/**
 * The persona template library's data (F-035, CR-070): the persona templates
 * every workspace may start from, one industry's playbook or all of them,
 * and those for one goal (CR-255), read while the picker is open (the last list stays while another
 * industry loads); and starting one, which copies it into
 * the workspace as the member's own personal persona.
 */
import { useListLibraryPersonas, useStartLibraryPersona, type Schemas } from "@ce/client";
import { useSaaSWorkspaces } from "@buildbase/sdk/react";
import { keepPreviousData, useQueryClient } from "@tanstack/react-query";

export type PersonaTemplate = Schemas.PersonaTemplate;

export function usePersonaTemplates(industry: string | null, goal: string | null) {
  const chosen = useSaaSWorkspaces().currentWorkspace !== null;
  return useListLibraryPersonas(
    {
      query: {
        ...(industry === null ? {} : { industry }),
        ...(goal === null ? {} : { goal }),
      },
    },
    { enabled: chosen, placeholderData: keepPreviousData },
  );
}

export function useStartPersonaTemplate() {
  const queryClient = useQueryClient();
  return useStartLibraryPersona({
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["listPersonas"] }),
  });
}
