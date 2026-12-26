/** Reading the workspace's mailboxes and sending domains, for every screen that shows them (CR-228). */
import { useListMailboxes, useListSendingDomains } from "@ce/client";
import { RESEARCH_PROGRESS_REFRESH_SECONDS } from "@ce/core/constants";
import { MS_PER_SECOND } from "@ce/core/time";
import { useWorkspaceChosen } from "./workspace-chosen.ts";

/** `watching`: someone signs in to one in another browser, so it is read again by itself. */
export function useMailboxes(watching = false) {
  return useListMailboxes(
    {},
    {
      enabled: useWorkspaceChosen(),
      refetchOnWindowFocus: watching,
      refetchInterval: watching ? RESEARCH_PROGRESS_REFRESH_SECONDS * MS_PER_SECOND : false,
    },
  );
}

export function useSendingDomains() {
  return useListSendingDomains({}, { enabled: useWorkspaceChosen() });
}
