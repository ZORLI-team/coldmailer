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
import { t } from "../../../messages/index.ts";
import { useMailboxes, useThreadCounts, type InboxFilter, type ViewFilters } from "../queries.ts";
import { filterKey, INTENTS, LEADING_FILTERS, VIEWS, viewKey } from "./labels.ts";

const ALL_MAILBOXES = "all";

export interface ListFiltersProps {
  filters: ViewFilters;
  onChange: (change: Partial<ViewFilters>) => void;
}

function pillsFor(counts: Readonly<Record<string, number>>, open: InboxFilter): InboxFilter[] {
  const intents = INTENTS.filter((intent) => (counts[intent] ?? 0) > 0 || intent === open);
  return [...LEADING_FILTERS, ...intents, "all"];
}

/** Whose mail and which mailbox: My inbox, Team or All, and one mailbox when there are several. */
export function ScopeFilters({ filters, onChange }: ListFiltersProps) {
  const mailboxes = useMailboxes();
  const listed = mailboxes.data?.items ?? [];
  return (
    <>
      <SegmentedControl
        label={t("inbox.view.label")}
        options={VIEWS.map((view) => ({ value: view, label: t(viewKey(view)) }))}
        value={filters.view}
        onValueChange={(view) => {
          onChange({ view });
        }}
      />
      {listed.length < 2 ? null : (
        <Select
          value={filters.mailboxId ?? ALL_MAILBOXES}
          onValueChange={(value) => {
            onChange({ mailboxId: value === ALL_MAILBOXES ? null : value });
          }}
        >
          <SelectTrigger aria-label={t("inbox.mailbox.label")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_MAILBOXES}>{t("inbox.mailbox.all")}</SelectItem>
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
    <FilterPillRow aria-label={t("inbox.filter.label")} className="ce-inbox__pills">
      {pillsFor(known, filters.filter).map((filter) => (
        <FilterPill
          key={filter}
          pressed={filters.filter === filter}
          count={known[filter]}
          onClick={() => {
            onChange({ filter });
          }}
        >
          {t(filterKey(filter))}
        </FilterPill>
      ))}
    </FilterPillRow>
  );
}

export function ListFilters(props: ListFiltersProps) {
  return (
    <div className="ce-inbox__filters">
      <ScopeFilters {...props} />
      <LabelPills {...props} />
    </div>
  );
}
