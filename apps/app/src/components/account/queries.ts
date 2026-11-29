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
  useConfirmAccountSuggestion,
  useDismissAccountSuggestion,
  useGetAccount,
  useGetCompanyTimeline,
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

/** One page of the company's timeline (CR-131); `cursor` is the previous page's `next`. */
export function useTimeline(companyId: string, cursor: string | undefined) {
  const chosen = useSaaSWorkspaces().currentWorkspace !== null;
  return useGetCompanyTimeline(
    { path: { id: companyId }, query: cursor === undefined ? {} : { cursor } },
    { enabled: chosen },
  );
}

/** The changes a person makes to the account; each refreshes it and the timeline. */
export function useAccountChanges() {
  const queryClient = useQueryClient();
  const refresh = {
    onSuccess: () =>
      Promise.all(
        ["getAccount", "getCompanyTimeline"].map((key) =>
          queryClient.invalidateQueries({ queryKey: [key] }),
        ),
      ),
  };
  return {
    addCommitment: useAddAccountCommitment(refresh),
    updateCommitment: useUpdateAccountCommitment(refresh),
    removeCommitment: useRemoveAccountCommitment(refresh),
    addNote: useAddAccountNote(refresh),
    updateNote: useUpdateAccountNote(refresh),
    removeNote: useRemoveAccountNote(refresh),
    addRelationship: useAddAccountRelationship(refresh),
    removeRelationship: useRemoveAccountRelationship(refresh),
    removeIntroduction: useRemoveAccountIntroduction(refresh),
    keepSuggestion: useConfirmAccountSuggestion(refresh),
    dismissSuggestion: useDismissAccountSuggestion(refresh),
  };
}
export type AccountChanges = ReturnType<typeof useAccountChanges>;

/** Each person by id, from the account's groups. */
export function peopleById(account: Account): Map<string, Person> {
  return new Map(account.people.flatMap((group) => group.people).map((each) => [each.id, each]));
}

export function nameOf(person: Person | undefined, fallback: string): string {
  return person?.name ?? person?.email ?? fallback;
}
