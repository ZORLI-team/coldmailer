/**
 * The mutation hook factory (AC-F016-2): `createMutationHook("replayDeadLetter")`
 * is a React Query mutation that sends the operation with the input given to
 * `mutate`, with pending, error (an ApiError) and data states. Operations that
 * need no input are called as `mutate({})`.
 */
import {
  useMutation,
  type UseMutationOptions,
  type UseMutationResult,
} from "@tanstack/react-query";
import type { ApiError } from "../errors/api-error.ts";
import type { CallArgs, OperationInput, OperationOutput } from "../http/client.ts";
import type { OperationId } from "../generated/operations.ts";
import { useApiClient } from "./api-provider.tsx";

/** What `mutate` takes: the operation's input (`{}` when it needs none). */
export type MutationVariables<Id extends OperationId> = OperationInput<Id>;

export type MutationHookOptions<Id extends OperationId> = Omit<
  UseMutationOptions<OperationOutput<Id>, ApiError, MutationVariables<Id>>,
  "mutationFn"
>;

export type MutationHook<Id extends OperationId> = (
  options?: MutationHookOptions<Id>,
) => UseMutationResult<OperationOutput<Id>, ApiError, MutationVariables<Id>>;

export function createMutationHook<Id extends OperationId>(id: Id): MutationHook<Id> {
  return (options) => {
    const client = useApiClient();
    return useMutation({
      mutationKey: [id],
      ...options,
      mutationFn: (variables) => client.call(id, ...([variables] as CallArgs<Id>)),
    });
  };
}
