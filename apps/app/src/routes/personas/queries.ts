/**
 * The persona screens' data (F-034): the personas the member may see, one
 * persona at a version, the workspace's offers to pick from, and the
 * changes (create, save a version, share or un-share), which refresh what
 * they touch once they land.
 */
import {
  useChangeResourceScope,
  useCreatePersona,
  useGetPersona,
  useListOffers,
  useListPersonas,
  useSavePersonaVersion,
  type Schemas,
} from "@ce/client";
import { useSaaSWorkspaces } from "@buildbase/sdk/react";
import { useQueryClient } from "@tanstack/react-query";

export type Persona = Schemas.Persona;
export type PersonaSummary = Schemas.PersonaSummary;
export type PersonaInput = Schemas.PersonaInput;
export type SeniorityLevel = Persona["seniority"]["values"][number];

function useWorkspaceChosen(): boolean {
  return useSaaSWorkspaces().currentWorkspace !== null;
}

export function usePersonas(archived = false) {
  return useListPersonas(archived ? { query: { archived: "true" } } : {}, {
    enabled: useWorkspaceChosen(),
  });
}

export function usePersona(id: string, version: number | undefined, enabled = true) {
  const chosen = useWorkspaceChosen();
  return useGetPersona(
    { path: { id }, query: version === undefined ? {} : { version } },
    { enabled: chosen && enabled },
  );
}

/** The workspace's offers, for the persona's offer picker. */
export function useOfferChoices() {
  return useListOffers({}, { enabled: useWorkspaceChosen() });
}

export function usePersonaChanges() {
  const queryClient = useQueryClient();
  const refresh =
    (...keys: string[]) =>
    () =>
      Promise.all(keys.map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
  return {
    create: useCreatePersona({ onSuccess: refresh("listPersonas") }),
    save: useSavePersonaVersion({ onSuccess: refresh("listPersonas", "getPersona") }),
    share: useChangeResourceScope({ onSuccess: refresh("listPersonas", "getPersona") }),
  };
}

export type PersonaChanges = ReturnType<typeof usePersonaChanges>;
