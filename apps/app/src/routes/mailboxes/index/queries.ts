/**
 * The Mailboxes screen's data (F-018, F-021, F-022): every mailbox's health
 * and today's sending, the sending domains' checks, and resuming a mailbox
 * the bounce rate paused, which refreshes the list once it lands.
 */
import {
  useGetMailboxHealth,
  useListSendingDomains,
  useResumeMailboxSends,
  type Schemas,
} from "@ce/client";
import { useSaaSWorkspaces } from "@buildbase/sdk/react";
import { useQueryClient } from "@tanstack/react-query";

export type MailboxHealth = Schemas.MailboxHealth;
export type SendingDomain = Schemas.SendingDomain;

function useWorkspaceChosen(): boolean {
  return useSaaSWorkspaces().currentWorkspace !== null;
}

export function useMailboxHealth() {
  return useGetMailboxHealth({}, { enabled: useWorkspaceChosen() });
}

export function useSendingDomains() {
  return useListSendingDomains({}, { enabled: useWorkspaceChosen() });
}

export function useResume() {
  const queryClient = useQueryClient();
  return useResumeMailboxSends({
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["getMailboxHealth"] }),
  });
}

export type Resume = ReturnType<typeof useResume>;
