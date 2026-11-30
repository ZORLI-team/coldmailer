/**
 * The inbox's labels, mailboxes and saved views in the app's left
 * navigation, under Inbox (CR-135), the way Linear and Slack list views
 * and channels: the list column keeps one line of title and whose mail,
 * and the search. Desktop only; below 1200 px the list head keeps its
 * pills and Filters sheet (`compact-filters.tsx`). The shell leaves an
 * empty slot under the current section (`data-nav-slot`); without one (a
 * test rendering the screen alone) the same controls render in place.
 */
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useMailboxes, useThreadCounts, type ViewFilters } from "../queries.ts";
import { filterKey, INTENTS, LEADING_FILTERS } from "./labels.ts";
import { iw } from "./messages.ts";
import { SavedViews } from "./saved-views.tsx";
import type { InboxFilter } from "./search-params.ts";

export interface NavFiltersProps {
  filters: ViewFilters;
  show: (filters: ViewFilters) => void;
}

function pillsFor(counts: Readonly<Record<string, number>>, open: InboxFilter): InboxFilter[] {
  const intents = INTENTS.filter((intent) => (counts[intent] ?? 0) > 0 || intent === open);
  return [...LEADING_FILTERS, ...intents, "all"];
}

/**
 * The navigation's slot for the current section: undefined until looked
 * for (so the list mounts once, in its final place), null when there is none.
 */
function useNavSlot(section: string): Element | null | undefined {
  const [slot, setSlot] = useState<Element | null | undefined>(undefined);
  useEffect(() => {
    setSlot(document.querySelector(`[data-nav-slot="${section}"]`));
  }, [section]);
  return slot;
}

function SubnavItem({
  pressed,
  count,
  onClick,
  children,
}: {
  pressed: boolean;
  count?: number | undefined;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" aria-pressed={pressed} className="ce-app-subnav__item" onClick={onClick}>
      <span className="ce-app-subnav__label">{children}</span>
      {count === undefined || count === 0 ? null : (
        <>
          {" "}
          <span className="ce-app-subnav__count">{count}</span>
        </>
      )}
    </button>
  );
}

function NavFilterList({ filters, show }: NavFiltersProps) {
  const counts = useThreadCounts(filters);
  const known = counts.data?.counts ?? {};
  const mailboxes = useMailboxes().data?.items ?? [];
  const change = (next: Partial<ViewFilters>) => {
    show({ ...filters, ...next });
  };
  return (
    <div className="ce-app-subnav">
      <div role="group" aria-label={iw("inbox.filter.label")} className="ce-app-subnav__group">
        {pillsFor(known, filters.filter).map((filter) => (
          <SubnavItem
            key={filter}
            pressed={filters.filter === filter}
            count={known[filter]}
            onClick={() => {
              change({ filter });
            }}
          >
            {iw(filterKey(filter))}
          </SubnavItem>
        ))}
      </div>
      {mailboxes.length < 2 ? null : (
        <div role="group" aria-label={iw("inbox.mailbox.label")} className="ce-app-subnav__group">
          <p className="ce-app-subnav__heading" aria-hidden="true">
            {iw("inbox.mailbox.label")}
          </p>
          <SubnavItem
            pressed={filters.mailboxId === null}
            onClick={() => {
              change({ mailboxId: null });
            }}
          >
            {iw("inbox.mailbox.all")}
          </SubnavItem>
          {mailboxes.map((mailbox) => (
            <SubnavItem
              key={mailbox.id}
              pressed={filters.mailboxId === mailbox.id}
              onClick={() => {
                change({ mailboxId: mailbox.id });
              }}
            >
              {mailbox.address}
            </SubnavItem>
          ))}
        </div>
      )}
      <div className="ce-app-subnav__views">
        <SavedViews current={filters} onOpen={show} />
      </div>
    </div>
  );
}

/** The inbox's filters in the navigation's slot under Inbox, or in place when there is none. */
export function NavFilters(props: NavFiltersProps) {
  const slot = useNavSlot("inbox");
  if (slot === undefined) return null;
  const list = <NavFilterList {...props} />;
  return slot === null ? list : createPortal(list, slot);
}
