/**
 * The connect screen's data (F-018): the mailboxes the member sees, what
 * they may connect through, and the changes, which refresh the list once
 * they land.
 */
import {
  useConnectSmtpMailbox,
  useGetMailboxConnectOptions,
  useListMailboxes,
  useStartMailboxOAuth,
  type Schemas,
} from "@ce/client";
import { RESEARCH_PROGRESS_REFRESH_SECONDS } from "@ce/core/constants";
import { MS_PER_SECOND } from "@ce/core/time";
import { useQueryClient } from "@tanstack/react-query";
import { useWorkspaceChosen } from "../../../lib/workspace-chosen.ts";

export type Mailbox = Schemas.Mailbox;
export type ConnectOptions = Schemas.MailboxConnectOptions;
export type SmtpMailbox = Schemas.SmtpMailbox;
export type Visibility = Mailbox["visibility"];
export type OAuthProvider = "google";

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
