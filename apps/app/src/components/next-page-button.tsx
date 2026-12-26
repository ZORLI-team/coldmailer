/**
 * The end of a list that `useNextPages` reads (CR-204, CR-237): the next page
 * comes by itself when the reader scrolls to it, and "Show more" stays for a
 * keyboard, a screen reader and a page that did not come. It says how many of
 * all are shown where the total is known. Put it under the last row, inside
 * what scrolls: a Table's `end`, or after a List. A list with something else
 * below it on the page passes `auto={false}`, so that stays in reach.
 */
import { Button } from "@ce/ui";
import type { ApiError } from "@ce/client";
import { useEffect, useRef, type ComponentProps, type ReactNode, type RefObject } from "react";
import { formatCount } from "../lib/format.ts";
import { t } from "../messages/index.ts";
import { ApiProblem } from "./problem/api-problem.tsx";

export interface NextPageButtonProps {
  pages: {
    readonly data: unknown;
    readonly items: readonly unknown[];
    readonly error: ApiError | null;
    readonly hasNextPage: boolean;
    readonly isFetchingNextPage: boolean;
    readonly isFetchNextPageError: boolean;
    readonly fetchNextPage: (options: { cancelRefetch: boolean }) => unknown;
  };
  area: ComponentProps<typeof ApiProblem>["area"];
  children: ReactNode;
  /** All that match, on every page. */
  total?: number | undefined;
  auto?: boolean;
}

/** How far before its end a list reads on, so that rows are there when the reader arrives. */
const AHEAD = "50%";

/** What scrolls around `element`; null is the window. */
function scrollerOf(element: Element): Element | null {
  for (let each = element.parentElement; each !== null; each = each.parentElement)
    if (
      ["auto", "scroll"].includes(getComputedStyle(each).overflowY) &&
      each.scrollHeight > each.clientHeight
    )
      return each === document.documentElement || each === document.body ? null : each;
  return null;
}

/** Calls `reach` each time the end of the list comes near while `on`. */
function useReached(end: RefObject<HTMLElement | null>, on: boolean, reach: () => void) {
  const latest = useRef(reach);
  useEffect(() => {
    latest.current = reach;
  });
  useEffect(() => {
    const element = end.current;
    if (!on || element === null || !("IntersectionObserver" in window)) return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some(({ isIntersecting }) => isIntersecting)) latest.current();
      },
      { root: scrollerOf(element), rootMargin: `0px 0px ${AHEAD} 0px` },
    );
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [end, on]);
}

export function NextPageButton({ pages, area, children, total, auto = true }: NextPageButtonProps) {
  const end = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, items } = pages;
  // A page already on its way is waited for, not asked for again.
  const more = () => {
    pages.fetchNextPage({ cancelRefetch: false });
  };
  // After a page that failed only a press tries again, so a list never asks in a loop.
  useReached(end, auto && hasNextPage && !isFetchingNextPage && !isFetchNextPageError, more);
  // The list says itself that its first page did not come.
  if (pages.data === undefined || (!hasNextPage && pages.error === null)) return null;
  return (
    <div ref={end} className="ce-app-list-end">
      <ApiProblem area={area} error={pages.error} />
      {hasNextPage ? (
        <Button busy={isFetchingNextPage} onClick={more}>
          {children}
        </Button>
      ) : null}
      {hasNextPage && total !== undefined && total > items.length ? (
        <span className="ui-small">
          {t("list.shown", { shown: formatCount(items.length), total: formatCount(total) })}
        </span>
      ) : null}
    </div>
  );
}
