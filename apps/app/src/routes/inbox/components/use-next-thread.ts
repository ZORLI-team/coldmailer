/**
 * Where the inbox goes once a reply is decided (CR-237): the next thread of
 * the list whose answer waits for a person, or back to the list.
 */
import { APP_ROUTES } from "@ce/core/app-routes";
import { getRouteApi, useNavigate } from "@tanstack/react-router";
import { after } from "../../../lib/after.ts";
import { filtersOf, useThreadPages, type InboxThread } from "../queries.ts";

const route = getRouteApi("/inbox/");

const waits = ({ reply }: InboxThread) => reply === "needs_approval" || reply === "needs_input";

export type GoOn = "next" | "close";

export function useNextThread(threadId: string) {
  const search = route.useSearch();
  const navigate = useNavigate();
  const { items } = useThreadPages(filtersOf(search), search.assigned === "me");
  const next = after(items, ({ id }) => id === threadId, waits);
  return {
    hasNext: next !== undefined,
    /** Asked before the change: the list may have moved on after it. */
    go: (where: GoOn) => {
      void navigate({
        to: APP_ROUTES.inbox,
        search: { ...search, thread: where === "next" ? next?.id : undefined },
        // What was typed is saved with the decision, so leaving is not asked about.
        ignoreBlocker: true,
      });
    },
  };
}
