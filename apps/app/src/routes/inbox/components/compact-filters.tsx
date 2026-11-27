/**
 * The inbox list's head on a phone or tablet (T-094, CR-114; boards
 * MobileInbox and TabletInbox): the title with Search and Filters beside it,
 * then the label pills in one row that scrolls sideways, so the first
 * conversation shows without scrolling. Search opens under the title (and
 * stays open while a search is on). Filters opens a sheet with whose mail,
 * which mailbox and the saved views; its button says how many are on.
 */
import { Button, Icon, Sheet, SheetContent } from "@ce/ui";
import { useState } from "react";
import { t } from "../../../messages/index.ts";
import type { ViewFilters } from "../queries.ts";
import { LabelPills, ScopeFilters } from "./list-filters.tsx";
import { iw } from "./messages.ts";
import { SavedViews } from "./saved-views.tsx";
import { SearchBox } from "./search-box.tsx";
import { DEFAULT_VIEW } from "./search-params.ts";

export interface CompactFiltersProps {
  filters: ViewFilters;
  onSearch: (query: string | null) => void;
  show: (filters: ViewFilters) => void;
}

/** How many of the sheet's filters differ from the defaults. */
export function filtersOn(filters: ViewFilters): number {
  return (filters.view === DEFAULT_VIEW ? 0 : 1) + (filters.mailboxId === null ? 0 : 1);
}

export function CompactFilters({ filters, onSearch, show }: CompactFiltersProps) {
  const [searching, setSearching] = useState(false);
  const [sheet, setSheet] = useState(false);
  const searchShown = searching || filters.query !== null;
  const on = filtersOn(filters);
  const change = (next: Partial<ViewFilters>) => {
    show({ ...filters, ...next });
  };
  return (
    <>
      <div className="ce-inbox__title-row">
        <h1 className="ui-display">{iw("inbox.title")}</h1>
        <div className="ce-inbox__title-actions">
          {/* Worded, so it is not taken for the app's own search (CR-123, UI-23). */}
          <Button
            aria-expanded={searchShown}
            onClick={() => {
              if (searchShown && filters.query !== null) onSearch(null);
              setSearching(!searchShown);
            }}
          >
            <Icon name="search" />
            {iw("search.button")}
          </Button>
          <Button
            aria-haspopup="dialog"
            onClick={() => {
              setSheet(true);
            }}
          >
            <Icon name="filter" />
            {on === 0 ? iw("filters.open") : iw("filters.openCount", { count: on })}
          </Button>
        </div>
      </div>
      {searchShown ? (
        <SearchBox key={filters.query ?? ""} query={filters.query} onSearch={onSearch} />
      ) : null}
      <LabelPills filters={filters} onChange={change} />
      <Sheet open={sheet} onOpenChange={setSheet}>
        <SheetContent title={iw("filters.title")} closeLabel={t("app.close")}>
          <div className="ce-inbox__sheet ce-inbox__filter-sheet">
            <p className="ui-small ce-inbox__muted">{iw("filters.text")}</p>
            <ScopeFilters filters={filters} onChange={change} />
            <div>
              <SavedViews
                current={filters}
                onOpen={(saved) => {
                  show(saved);
                  setSheet(false);
                }}
              />
            </div>
            <Button
              variant="primary"
              onClick={() => {
                setSheet(false);
              }}
            >
              {iw("filters.done")}
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
