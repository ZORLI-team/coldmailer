/**
 * A company's account (CR-124): what we told it, its notes, people (with
 * the colleagues someone named who are not contacts yet, CR-130) and
 * conversations, and the changes a person makes there. Every change
 * refreshes the account.
 */
import {
  useAddAccountCommitment,
  useAddAccountNote,
  useAddAccountRelationship,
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

export type Account = Schemas.Account;
export type Commitment = Schemas.AccountCommitment;
export type CommitmentInput = Schemas.AccountCommitmentInput;
export type Note = Schemas.AccountNote;
export type Relationship = Schemas.AccountRelationship;
export type Introduction = Schemas.AccountIntroduction;
export type Person = Schemas.AccountPerson;

export function useAccount(companyId: string) {
  const chosen = useSaaSWorkspaces().currentWorkspace !== null;
  return useGetAccount({ path: { id: companyId } }, { enabled: chosen });
}

/** The changes a person makes to the account; each refreshes it. */
export function useAccountChanges() {
  const queryClient = useQueryClient();
  const refresh = { onSuccess: () => queryClient.invalidateQueries({ queryKey: ["getAccount"] }) };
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
