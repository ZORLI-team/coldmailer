/**
 * The query hook factory (AC-F016-2): `createQueryHook("listEvents")` is a
 * React Query hook that reads the operation through the client, keyed by
 * operation and input, with loading, error (an ApiError) and data states.
 */
import { useQuery, type UseQueryOptions, type UseQueryResult } from "@tanstack/react-query";
import type { ApiError } from "../errors/api-error.ts";
import type { CallArgs, OperationInput, OperationOutput } from "../http/client.ts";
import type { OperationId, Operations } from "../generated/operations.ts";
import { useApiClient } from "./api-provider.tsx";

/** The query key of an operation and its input, for invalidation and prefetching. */
export type ApiQueryKey<Id extends OperationId> = readonly [Id, OperationInput<Id> | undefined];

export function apiQueryKey<Id extends OperationId>(
  id: Id,
  input?: OperationInput<Id>,
): ApiQueryKey<Id> {
  return [id, input] as const;
}

export type QueryHookOptions<Id extends OperationId> = Omit<
  UseQueryOptions<OperationOutput<Id>, ApiError, OperationOutput<Id>, ApiQueryKey<Id>>,
  "queryKey" | "queryFn"
>;

export type QueryHookArgs<Id extends OperationId> = Operations[Id]["inputRequired"] extends true
  ? [input: OperationInput<Id>, options?: QueryHookOptions<Id>]
  : [input?: OperationInput<Id>, options?: QueryHookOptions<Id>];

export type QueryHook<Id extends OperationId> = (
  ...args: QueryHookArgs<Id>
) => UseQueryResult<OperationOutput<Id>, ApiError>;

export function createQueryHook<Id extends OperationId>(id: Id): QueryHook<Id> {
  return (...args) => {
    const client = useApiClient();
    const [input, options] = args;
    return useQuery({
      ...options,
      queryKey: apiQueryKey(id, input),
      queryFn: ({ signal }) => client.call(id, ...([input, { signal }] as CallArgs<Id>)),
    });
  };
}
