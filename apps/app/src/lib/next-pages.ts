/**
 * A list the API answers a page at a time, shown page after page as it is
 * scrolled or with "Show more" (CR-204, CR-237), so nothing past the first page is out of reach. The query
 * key starts with the operation's name, so the changes that refresh that
 * list refresh this too.
 */
import type { ApiError } from "@ce/client";
import { useInfiniteQuery, type InfiniteData } from "@tanstack/react-query";
import { useWorkspaceChosen } from "./workspace-chosen.ts";

interface Page<Item> {
  readonly items: readonly Item[];
  readonly nextCursor: string | null;
}

/** The part of a list's query that says where its page starts; null or undefined is the first page. */
export const pageFrom = (cursor: string | null | undefined): { cursor?: string } =>
  cursor === null || cursor === undefined ? {} : { cursor };

export function useNextPages<Item>(
  key: readonly unknown[],
  read: (cursor: string | undefined) => Promise<Page<Item>>,
  options: { readonly enabled?: boolean; readonly refetchInterval?: number } = {},
) {
  const { enabled = true, refetchInterval } = options;
  const pages = useInfiniteQuery<
    Page<Item>,
    ApiError,
    InfiniteData<Page<Item>, string | undefined>,
    readonly unknown[],
    string | undefined
  >({
    queryKey: [...key, "pages"],
    enabled: useWorkspaceChosen() && enabled,
    // Every page is read again, so the more there are the less often.
    ...(refetchInterval === undefined
      ? {}
      : {
          refetchInterval: ({ state }) =>
            refetchInterval * Math.max(1, state.data?.pages.length ?? 1),
        }),
    initialPageParam: undefined,
    getNextPageParam: ({ nextCursor }) => nextCursor ?? undefined,
    queryFn: ({ pageParam }) => read(pageParam),
  });
  return { ...pages, items: pages.data?.pages.flatMap(({ items }) => items) ?? [] };
}
