/**
 * The inbox's filters (AC-F028-2): My inbox, Team or All; one mailbox when
 * there are several; and the pills with their counts, read from the inbox's
 * event-maintained counters. Needs reply and Needs a look always show; an
 * intent shows once a thread has it, and the open filter always shows. On a
 * phone or tablet (T-094) the pills stay under the title and the rest moves
 * to a Filters sheet (`compact-filters.tsx`).
 */
import {
  FilterPill,
  FilterPillRow,
  SegmentedControl,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@ce/ui";
import { useMailboxes } from "../../../lib/mailboxes.ts";
import { iw } from "./messages.ts";
import { useThreadCounts, type InboxFilter, type ViewFilters } from "../queries.ts";
import { filterKey, INTENTS, LEADING_FILTERS, VIEWS, viewKey } from "./labels.ts";

const ALL_MAILBOXES = "all";

export interface ListFiltersProps {
  filters: ViewFilters;
  onChange: (change: Partial<ViewFilters>) => void;
}

export interface ScopeFiltersProps extends ListFiltersProps {
  /** Whether to draw the mailbox choice here; on a desktop it is in the navigation (CR-135). */
  mailbox?: boolean;
}

/** The filters worth showing: the fixed ones, and each intent that has mail or is open. */
export function pillsFor(
  counts: Readonly<Record<string, number>>,
  open: InboxFilter,
): InboxFilter[] {
  const intents = INTENTS.filter((intent) => (counts[intent] ?? 0) > 0 || intent === open);
  return [...LEADING_FILTERS, ...intents, "all"];
}

/** Whose mail and which mailbox: My inbox, Team or All, and one mailbox when there are several. */
export function ScopeFilters({ filters, onChange, mailbox = true }: ScopeFiltersProps) {
  const mailboxes = useMailboxes();
  const listed = mailboxes.data?.items ?? [];
  return (
    <>
      <SegmentedControl
        label={iw("inbox.view.label")}
        options={VIEWS.map((view) => ({ value: view, label: iw(viewKey(view)) }))}
        value={filters.view}
        onValueChange={(view) => {
          onChange({ view });
        }}
      />
      {!mailbox || listed.length < 2 ? null : (
        <Select
          value={filters.mailboxId ?? ALL_MAILBOXES}
          onValueChange={(value) => {
            onChange({ mailboxId: value === ALL_MAILBOXES ? null : value });
          }}
        >
          <SelectTrigger aria-label={iw("inbox.mailbox.label")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_MAILBOXES}>{iw("inbox.mailbox.all")}</SelectItem>
            {listed.map((mailbox) => (
              <SelectItem key={mailbox.id} value={mailbox.id}>
                {mailbox.address}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </>
  );
}

/** The label pills with their counts; below 1200 px one row that scrolls sideways (inbox.css). */
export function LabelPills({ filters, onChange }: ListFiltersProps) {
  const counts = useThreadCounts(filters);
  const known = counts.data?.counts ?? {};
  return (
    <FilterPillRow aria-label={iw("inbox.filter.label")} className="ce-inbox__pills">
      {pillsFor(known, filters.filter).map((filter) => (
        <FilterPill
          key={filter}
          pressed={filters.filter === filter}
          count={known[filter]}
          onClick={() => {
            onChange({ filter });
          }}
        >
          {iw(filterKey(filter))}
        </FilterPill>
      ))}
    </FilterPillRow>
  );
}
