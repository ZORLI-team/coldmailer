/**
 * Settings: contact finding's data (F-039, CR-074): the outside finders and
 * verifiers and whether this workspace may run each, the workspace's
 * `contact_finding` settings section (which addresses may be enrolled, and
 * the providers it turned on), and the changes. Every change refreshes both.
 */
import {
  useGetSetting,
  useListContactProviders,
  useRemoveContactProviderKey,
  useSaveContactProviderKey,
  useUpdateSetting,
  type Schemas,
} from "@ce/client";
import { useSaaSWorkspaces } from "@buildbase/sdk/react";
import { useQueryClient } from "@tanstack/react-query";

export type ContactProvider = Schemas.ContactProvider;

/** The workspace settings section of contact finding. */
export const CONTACT_FINDING_SECTION = "contact_finding";

export interface ContactFindingRules {
  readonly acceptRisky: boolean;
  readonly allowFreeMail: boolean;
  readonly finders: readonly string[];
  readonly verifiers: readonly string[];
}

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((each): each is string => typeof each === "string") : [];

/** The stored section, read defensively: anything unexpected counts as off. */
export function rulesOf(value: Readonly<Record<string, unknown>>): ContactFindingRules {
  return {
    acceptRisky: value["acceptRisky"] === true,
    allowFreeMail: value["allowFreeMail"] === true,
    finders: strings(value["finders"]),
    verifiers: strings(value["verifiers"]),
  };
}

/** The rules with the provider turned on or off, in the list of its kind. */
export function withProvider(
  rules: ContactFindingRules,
  provider: ContactProvider,
  on: boolean,
): ContactFindingRules {
  const field = provider.kind === "finder" ? "finders" : "verifiers";
  const others = rules[field].filter((each) => each !== provider.provider);
  return { ...rules, [field]: on ? [...others, provider.provider] : others };
}

function useWorkspaceChosen(): boolean {
  return useSaaSWorkspaces().currentWorkspace !== null;
}

export function useContactProviders() {
  return useListContactProviders({}, { enabled: useWorkspaceChosen() });
}

export function useContactFindingSetting() {
  return useGetSetting(
    { path: { section: CONTACT_FINDING_SECTION } },
    { enabled: useWorkspaceChosen() },
  );
}

export function useContactFindingChanges() {
  const queryClient = useQueryClient();
  const onSuccess = () =>
    Promise.all(
      ["listContactProviders", "getSetting"].map((key) =>
        queryClient.invalidateQueries({ queryKey: [key] }),
      ),
    );
  return {
    saveKey: useSaveContactProviderKey({ onSuccess }),
    forgetKey: useRemoveContactProviderKey({ onSuccess }),
    // Refreshed on a refusal too, so a change someone else made shows (409).
    saveSetting: useUpdateSetting({ onSettled: onSuccess }),
  };
}

export type ContactFindingChanges = ReturnType<typeof useContactFindingChanges>;
