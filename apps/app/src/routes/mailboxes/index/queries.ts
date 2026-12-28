/**
 * The Mailboxes screen's data (F-018, F-021, F-022): every mailbox's health
 * and today's sending, the sending domains' checks, and resuming a mailbox
 * the bounce rate paused, which refreshes the list once it lands. Also what
 * a mailbox's menu does (CR-163): its signature, a test email to yourself
 * and reading its new mail now.
 * and today's sending, the sending domains' checks, and the changes: resuming
 * a mailbox the bounce rate paused, and sharing one or making it private
 * (F-013), which refresh the lists once they land.
 */
import {
  useChangeResourceScope,
  useGetMailboxHealth,
  useListPlacementTests,
  useListSignatures,
  usePauseMailboxSends,
  useResumeMailboxSends,
  useSaveBounceLimits,
  useSaveSignature,
  useSendTestEmail,
  useStartPlacementTest,
  useSyncMailbox,
  type Schemas,
} from "@ce/client";
import { PLACEMENT_CHECK_MINUTES } from "@ce/core/constants";
import { MS_PER_MINUTE } from "@ce/core/time";
import { useQueryClient } from "@tanstack/react-query";
import { useEverySequence } from "../../../lib/every-page.ts";
import { useWorkspaceChosen } from "../../../lib/workspace-chosen.ts";
import { useRefresh } from "../../../lib/refresh.ts";

export type MailboxHealth = Schemas.MailboxHealth;
export type PlacementTest = Schemas.PlacementTest;
export type SendingDomain = Schemas.SendingDomain;

export function useMailboxHealth() {
  return useGetMailboxHealth({}, { enabled: useWorkspaceChosen() });
}

/** A pause changes the mailbox's health and what its waiting emails wait for (CR-202). */
const useSendingRefresh = () => useRefresh("getMailboxHealth", "listWaitingEmails");

/** Pauses a mailbox's sends (CR-168). */
export function usePause() {
  return usePauseMailboxSends({ onSuccess: useSendingRefresh() });
}

export function useResume() {
  return useResumeMailboxSends({ onSuccess: useSendingRefresh() });
}

/** One mailbox's own bounce limits (CR-183). */
export function useLimitsSave() {
  const queryClient = useQueryClient();
  return useSaveBounceLimits({
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["getMailboxHealth"] }),
  });
}

/** The person's own signature and each mailbox's (CR-163). */
export function useSignatures() {
  return useListSignatures({}, { enabled: useWorkspaceChosen() });
}

export function useSignatureSave() {
  const queryClient = useQueryClient();
  return useSaveSignature({
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["listSignatures"] }),
  });
}

/** The sequences a test email can be taken from. */
export function useTestSequences() {
  return useEverySequence();
}

/** A test counts as one of today's sends, so the list is read again. */
export function useTestEmail() {
  const queryClient = useQueryClient();
  return useSendTestEmail({
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["getMailboxHealth"] }),
  });
}

/** A mailbox's placement tests (CR-252), read again while one still waits for a copy. */
export function usePlacementTests(mailboxId: string) {
  return useListPlacementTests(
    { path: { id: mailboxId } },
    {
      enabled: useWorkspaceChosen(),
      refetchInterval: ({ state }) =>
        state.data?.items.some((test) => !test.finished) === true
          ? (PLACEMENT_CHECK_MINUTES * MS_PER_MINUTE) / 2
          : false,
    },
  );
}

/** A placement test counts as one of today's sends too. */
export function usePlacementStart() {
  return useStartPlacementTest({
    onSuccess: useRefresh("listPlacementTests", "getMailboxHealth"),
  });
}

export function useSyncNow() {
  const queryClient = useQueryClient();
  return useSyncMailbox({
    onSuccess: () =>
      Promise.all(
        ["getMailboxHealth", "listThreads"].map((key) =>
          queryClient.invalidateQueries({ queryKey: [key] }),
        ),
      ),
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
