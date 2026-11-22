/**
 * The sending domains screen's data (F-022): the workspace's domains with
 * their checks, the main domain setting, the Cloudflare token, and the
 * changes, which refresh the list once they land.
 */
import {
  useAddSendingDomain,
  useCheckSendingDomain,
  useForgetCloudflareToken,
  useGetSetting,
  useListSendingDomains,
  useRemoveSendingDomain,
  useSaveCloudflareToken,
  useUpdateSetting,
  useWriteSendingDomainRecords,
  type Schemas,
} from "@ce/client";
import { useSaaSWorkspaces } from "@buildbase/sdk/react";
import { useQueryClient } from "@tanstack/react-query";

export type SendingDomain = Schemas.SendingDomain;
export type DomainList = Schemas.SendingDomainList;
export type RecordCheck = SendingDomain["records"][number];

/** The settings section holding the workspace's main domain. */
export const MAIN_DOMAIN_SECTION = "sending_domains";

function useWorkspaceChosen(): boolean {
  return useSaaSWorkspaces().currentWorkspace !== null;
}

export function useDomains() {
  return useListSendingDomains({}, { enabled: useWorkspaceChosen() });
}

export function useMainDomainSetting() {
  return useGetSetting(
    { path: { section: MAIN_DOMAIN_SECTION } },
    { enabled: useWorkspaceChosen() },
  );
}

function useRefresh() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["listSendingDomains"] }),
      queryClient.invalidateQueries({ queryKey: ["getSetting"] }),
    ]);
}

export function useDomainChanges() {
  const onSuccess = useRefresh();
  return {
    add: useAddSendingDomain({ onSuccess }),
    check: useCheckSendingDomain({ onSuccess }),
    remove: useRemoveSendingDomain({ onSuccess }),
    write: useWriteSendingDomainRecords({ onSuccess }),
    saveToken: useSaveCloudflareToken({ onSuccess }),
    forgetToken: useForgetCloudflareToken({ onSuccess }),
    saveMainDomain: useUpdateSetting({ onSuccess }),
  };
}

export type DomainChanges = ReturnType<typeof useDomainChanges>;
