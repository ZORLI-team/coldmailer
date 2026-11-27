/**
 * Attributes (CR-127): the workspace's definitions, the values one company,
 * contact or member holds, and the changes people make. Every change
 * refreshes the lists, the values and the company's account, which answers
 * the values too.
 */
import {
  useArchiveAttribute,
  useClearAttributeValue,
  useCreateAttribute,
  useGetAttributeValues,
  useListAttributes,
  useReadAccess,
  useRestoreAttribute,
  useSetAttributeValue,
  useUpdateAttribute,
  type Schemas,
} from "@ce/client";
import { useSaaSWorkspaces } from "@buildbase/sdk/react";
import { useQueryClient } from "@tanstack/react-query";

export type Attribute = Schemas.Attribute;
export type AttributeValue = Schemas.AttributeValue;
export type AttributeInput = Schemas.AttributeInput;
export type AttributeTarget = Attribute["appliesTo"];
export type ValueType = Attribute["valueType"];

export const TARGETS: readonly AttributeTarget[] = ["company", "contact", "member"];
export const VALUE_TYPES: readonly ValueType[] = ["text", "number", "yes_no", "choice"];
/** On the member routes, `me` names the person signed in. */
export const ME = "me";

function useWorkspaceChosen(): boolean {
  return useSaaSWorkspaces().currentWorkspace !== null;
}

export function useAttributeList(archived = false) {
  return useListAttributes(
    { query: archived ? { archived: "true" } : {} },
    { enabled: useWorkspaceChosen() },
  );
}

export function useAttributeValues(target: AttributeTarget, entityId: string) {
  return useGetAttributeValues(
    { path: { target, entityId } },
    { enabled: useWorkspaceChosen() && entityId !== "" },
  );
}

const SETTINGS_UPDATE = "settings.update";

/** Whether the person may define attributes (Owners and Admins); a failed read counts as no. */
export function useDefinesAttributes(): boolean {
  const access = useReadAccess({}, { enabled: useWorkspaceChosen() });
  const held = access.data?.access;
  return held !== undefined && (held.isOwner || held.permissions.includes(SETTINGS_UPDATE));
}

function useRefresh() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all(
      ["listAttributes", "getAttributeValues", "getAccount"].map((key) =>
        queryClient.invalidateQueries({ queryKey: [key] }),
      ),
    );
}

export function useValueChanges() {
  const refresh = useRefresh();
  return {
    set: useSetAttributeValue({ onSuccess: refresh }),
    clear: useClearAttributeValue({ onSuccess: refresh }),
  };
}
export type ValueChanges = ReturnType<typeof useValueChanges>;

export function useDefinitionChanges() {
  const refresh = useRefresh();
  return {
    create: useCreateAttribute({ onSuccess: refresh }),
    update: useUpdateAttribute({ onSuccess: refresh }),
    archive: useArchiveAttribute({ onSuccess: refresh }),
    restore: useRestoreAttribute({ onSuccess: refresh }),
  };
}
export type DefinitionChanges = ReturnType<typeof useDefinitionChanges>;
