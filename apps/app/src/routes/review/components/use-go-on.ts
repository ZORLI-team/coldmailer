/**
 * Where Review goes once an email is decided (CR-237): the next one of the
 * queue, or the queue with nothing open. In a group it is the next of its
 * sample.
 */
import { APP_ROUTES } from "@ce/core/app-routes";
import { useNavigate } from "@tanstack/react-router";
import { after } from "../../../lib/after.ts";
import type { EmailGroup, QueueItem } from "../queries.ts";
import { emailSearch, isOpen, type OpenEmail } from "./open-email.ts";

export interface GoOn {
  readonly hasNext: boolean;
  readonly next: () => void;
  readonly close: () => void;
}

export function useGoOn(
  open: OpenEmail | undefined,
  items: readonly QueueItem[],
  group?: EmailGroup,
): GoOn {
  const navigate = useNavigate();
  const next: OpenEmail | undefined =
    group === undefined
      ? after(items, (item) => isOpen(item, open))
      : after(
          group.sample,
          (email) => isOpen(email, open),
          ({ state }) => state === "waiting",
        );
  const inGroup = group === undefined ? {} : { group: group.id };
  const close = () => {
    void navigate({
      to: APP_ROUTES.review,
      search: group === undefined ? { closed: true } : inGroup,
      // The email is decided, with what was typed: leaving it is not asked about.
      ignoreBlocker: true,
    });
  };
  return {
    hasNext: next !== undefined,
    next: () => {
      if (next === undefined) close();
      else
        void navigate({
          to: APP_ROUTES.review,
          search: { ...inGroup, ...emailSearch(next) },
          ignoreBlocker: true,
        });
    },
    close,
  };
}
