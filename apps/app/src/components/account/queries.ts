/**
 * A company's account (CR-124): what we told it, its notes, people (with
 * the colleagues someone named who are not contacts yet, CR-130) and
 * conversations, and the changes a person makes there; the commitments
 * suggested from sent mail and the timeline (CR-131). Every change
 * refreshes the account and the timeline.
 */
import {
  useAddAccountCommitment,
  useAddAccountNote,
  useAddAccountRelationship,
  useApiClient,
  useConfirmAccountSuggestion,
  useDismissAccountSuggestion,
  useGetAccount,
  useRemoveAccountCommitment,
  useRemoveAccountIntroduction,
  useRemoveAccountNote,
  useRemoveAccountRelationship,
  useUpdateAccountCommitment,
  useUpdateAccountNote,
  type Schemas,
} from "@ce/client";
import { useSaaSWorkspaces } from "@buildbase/sdk/react";
import { useQueryClient } from "@tanstack/react-query";
import { THREADS_LABEL } from "@ce/core/permissions";
import { useHolds } from "../../lib/access.ts";
import { pageFrom, useNextPages } from "../../lib/next-pages.ts";

export type Account = Schemas.Account;
export type Commitment = Schemas.AccountCommitment;
export type CommitmentInput = Schemas.AccountCommitmentInput;
export type Note = Schemas.AccountNote;
export type Relationship = Schemas.AccountRelationship;
export type Introduction = Schemas.AccountIntroduction;
export type Person = Schemas.AccountPerson;
export type Suggestion = Schemas.AccountCommitmentSuggestion;
export type TimelineEntry = Schemas.AccountTimelineEntry;

export function useAccount(companyId: string) {
  const chosen = useSaaSWorkspaces().currentWorkspace !== null;
  return useGetAccount({ path: { id: companyId } }, { enabled: chosen });
}

/** The company's timeline (CR-131), newest first, page after page. */
export function useTimeline(companyId: string) {
  const client = useApiClient();
  return useNextPages<TimelineEntry>(["getCompanyTimeline", companyId], (cursor) =>
    client.call("getCompanyTimeline", { path: { id: companyId }, query: pageFrom(cursor) }),
  );
}

/** The changes a person makes to the account; each refreshes it and the timeline. */
export function useAccountChanges() {
  const queryClient = useQueryClient();
  const reread = () =>
    Promise.all(
      ["getAccount", "getCompanyTimeline"].map((key) =>
        queryClient.invalidateQueries({ queryKey: [key] }),
      ),
    );
  const refresh = { onSuccess: reread };
  return {
    addCommitment: useAddAccountCommitment(refresh),
    updateCommitment: useUpdateAccountCommitment(refresh),
    removeCommitment: useRemoveAccountCommitment(refresh),
    addNote: useAddAccountNote(refresh),
    updateNote: useUpdateAccountNote({
      onSuccess: reread,
      // A teammate may have saved it first: their version is read, to show it beside this one.
      onError: () => void reread(),
    }),
    removeNote: useRemoveAccountNote(refresh),
    addRelationship: useAddAccountRelationship(refresh),
    removeRelationship: useRemoveAccountRelationship(refresh),
    removeIntroduction: useRemoveAccountIntroduction(refresh),
    keepSuggestion: useConfirmAccountSuggestion(refresh),
    dismissSuggestion: useDismissAccountSuggestion(refresh),
  };
}
export type AccountChanges = ReturnType<typeof useAccountChanges>;

/** Whether the person may change what the account holds; its buttons are not shown otherwise. */
export function useMayChangeAccount(): boolean {
  return useHolds(THREADS_LABEL) !== false;
}

/** Each person by id, from the account's groups. */
export function peopleById(account: Account): Map<string, Person> {
  return new Map(account.people.flatMap((group) => group.people).map((each) => [each.id, each]));
}

export function nameOf(person: Person | undefined, fallback: string): string {
  return person?.name ?? person?.email ?? fallback;
}
