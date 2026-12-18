/**
 * Member-leave transfers' data (AC-F013-3, CR-139): the items of members who
 * left, waiting for a new owner, and giving one leaver's items to a member.
 */
import { useListPendingTransfers, useTransferItems, type Schemas } from "@ce/client";
import { useQueryClient } from "@tanstack/react-query";
import { useWorkspaceChosen } from "../../../lib/workspace-chosen.ts";

export type AwaitingItem = Schemas.AwaitingItem;

export function useAwaitingTransfers(enabled: boolean) {
  return useListPendingTransfers({}, { enabled: useWorkspaceChosen() && enabled });
}

export function useGiveItems() {
  const queryClient = useQueryClient();
  return useTransferItems({
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["listPendingTransfers"] }),
  });
}

/** One person who left and their waiting items, in the order the API listed them. */
export interface Leaver {
  userId: string;
  items: AwaitingItem[];
}

export function leaversOf(items: readonly AwaitingItem[]): Leaver[] {
  const byOwner = new Map<string, AwaitingItem[]>();
  for (const item of items) {
    if (item.ownerId === null) continue;
    const theirs = byOwner.get(item.ownerId) ?? [];
    theirs.push(item);
    byOwner.set(item.ownerId, theirs);
  }
  return [...byOwner].map(([userId, theirs]) => ({ userId, items: theirs }));
}
