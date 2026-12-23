/**
 * The Mailboxes screen's data (F-018, F-021, F-022): every mailbox's health
 * and today's sending, the sending domains' checks, and the changes: resuming
 * a mailbox the bounce rate paused, and sharing one or making it private
 * (F-013), which refresh the lists once they land.
 */
import {
  useChangeResourceScope,
  useGetMailboxHealth,
  useListSendingDomains,
  useResumeMailboxSends,
  type Schemas,
} from "@ce/client";
import { useQueryClient } from "@tanstack/react-query";
import { useWorkspaceChosen } from "../../../lib/workspace-chosen.ts";

export type MailboxHealth = Schemas.MailboxHealth;
export type SendingDomain = Schemas.SendingDomain;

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

/** Shares a mailbox or makes it private; every list that says which refreshes. */
export function useShare() {
  const queryClient = useQueryClient();
  return useChangeResourceScope({
    onSuccess: () =>
      Promise.all(
        ["getMailboxHealth", "listMailboxes"].map((operation) =>
          queryClient.invalidateQueries({ queryKey: [operation] }),
        ),
      ),
  });
}

export type Share = ReturnType<typeof useShare>;

export type Resume = ReturnType<typeof useResume>;
