/**
 * The connect screen's data (F-018): the mailboxes the member sees, what
 * they may connect through, and the changes, which refresh the list once
 * they land.
 */
import {
  useConnectSmtpMailbox,
  useGetMailboxConnectOptions,
  useListMailboxes,
  useRemoveMailbox,
  useStartMailboxOAuth,
  type Schemas,
} from "@ce/client";
import { useSaaSWorkspaces } from "@buildbase/sdk/react";
import { useQueryClient } from "@tanstack/react-query";

export type Mailbox = Schemas.Mailbox;
export type ConnectOptions = Schemas.MailboxConnectOptions;
export type SmtpMailbox = Schemas.SmtpMailbox;
export type Visibility = Mailbox["visibility"];
export type OAuthProvider = "google" | "microsoft";

function useWorkspaceChosen(): boolean {
  return useSaaSWorkspaces().currentWorkspace !== null;
}

export function useMailboxes() {
  return useListMailboxes({}, { enabled: useWorkspaceChosen() });
}

export function useConnectOptions() {
  return useGetMailboxConnectOptions({}, { enabled: useWorkspaceChosen() });
}

function useRefresh() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ["listMailboxes"] });
}

export function useStartOAuth() {
  return useStartMailboxOAuth();
}

export function useConnectSmtp() {
  return useConnectSmtpMailbox({ onSuccess: useRefresh() });
}

export function useRemove() {
  return useRemoveMailbox({ onSuccess: useRefresh() });
}
