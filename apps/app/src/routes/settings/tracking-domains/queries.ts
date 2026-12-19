/**
 * Settings: tracking domains' data (F-045): the workspace's tracking
 * domains with the CNAME each needs, whether the instance has Cloudflare
 * for SaaS set up (and, for instance admins, the setup itself), and the
 * changes, which refresh the list once they land.
 */
import {
  useAddTrackingDomain,
  useCheckTrackingDomain,
  useForgetTrackingDomainsSetup,
  useGetTrackingDomainsSetup,
  useListTrackingDomains,
  useRemoveTrackingDomain,
  useSaveTrackingDomainsSetup,
  useUpdateTrackingDomain,
  type Schemas,
} from "@ce/client";
import { useQueryClient } from "@tanstack/react-query";
import { useWorkspaceChosen } from "../../../lib/workspace-chosen.ts";

export type TrackingDomain = Schemas.TrackingDomain;
export type TrackingDomainList = Schemas.TrackingDomainList;
export type TrackingSetup = Schemas.TrackingDomainsSetup;

export function useTrackingDomains() {
  return useListTrackingDomains({}, { enabled: useWorkspaceChosen() });
}

/** The instance's setup; asked only for instance admins. */
export function useTrackingSetup(enabled: boolean) {
  return useGetTrackingDomainsSetup({}, { enabled: useWorkspaceChosen() && enabled });
}

export function useTrackingChanges() {
  const queryClient = useQueryClient();
  const onSuccess = () =>
    Promise.all(
      ["listTrackingDomains", "getTrackingDomainsSetup"].map((key) =>
        queryClient.invalidateQueries({ queryKey: [key] }),
      ),
    );
  return {
    add: useAddTrackingDomain({ onSuccess }),
    check: useCheckTrackingDomain({ onSuccess }),
    remove: useRemoveTrackingDomain({ onSuccess }),
    /** Where a domain's home page sends visitors (CR-145). */
    update: useUpdateTrackingDomain({ onSuccess }),
    saveSetup: useSaveTrackingDomainsSetup({ onSuccess }),
    forgetSetup: useForgetTrackingDomainsSetup({ onSuccess }),
  };
}

export type TrackingChanges = ReturnType<typeof useTrackingChanges>;
