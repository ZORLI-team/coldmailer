/**
 * The connect screen's data (F-018): the mailboxes the member sees, what
 * they may connect through, and the changes, which refresh the list once
 * they land.
 */
import {
  useConnectSmtpMailbox,
  useGetMailboxConnectOptions,
  useStartMailboxOAuth,
  type Schemas,
} from "@ce/client";
import { useWorkspaceChosen } from "../../../lib/workspace-chosen.ts";
import { useRefresh } from "../../../lib/refresh.ts";

export type Mailbox = Schemas.Mailbox;
export type ConnectOptions = Schemas.MailboxConnectOptions;
export type SmtpMailbox = Schemas.SmtpMailbox;
export type Visibility = Mailbox["visibility"];
export type OAuthProvider = "google";

export function useConnectOptions() {
  return useGetMailboxConnectOptions({}, { enabled: useWorkspaceChosen() });
}

export function useStartOAuth() {
  return useStartMailboxOAuth();
}

export function useConnectSmtp() {
  return useConnectSmtpMailbox({ onSuccess: useRefresh("listMailboxes") });
}
