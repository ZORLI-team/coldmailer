/**
 * The inbox's search (AC-F028-3): words find subjects, people and message
 * text across the mailboxes you may read; `from:`, `to:`, `mailbox:` and
 * `company:` narrow it. Submitting puts the words in the address bar.
 */
import { Button, Icon, Input } from "@ce/ui";
import { useId, useState, type SyntheticEvent } from "react";
import { t } from "../../../messages/index.ts";

export interface SearchBoxProps {
  query: string | null;
  onSearch: (query: string | null) => void;
}

export function SearchBox({ query, onSearch }: SearchBoxProps) {
  const [value, setValue] = useState(query ?? "");
  const hintId = useId();
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    const trimmed = value.trim();
    onSearch(trimmed === "" ? null : trimmed);
  };
  return (
    <form
      role="search"
      aria-label={t("inbox.search.label")}
      className="ce-inbox__search"
      onSubmit={submit}
    >
      <div className="ce-inbox__search-row">
        <Input
          type="search"
          aria-label={t("inbox.search.label")}
          aria-describedby={hintId}
          placeholder={t("inbox.search.placeholder")}
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
          }}
        />
        <Button type="submit" aria-label={t("inbox.search.submit")}>
          <Icon name="search" />
        </Button>
      </div>
      <span id={hintId} className="ui-small ce-inbox__hint">
        {t("inbox.search.hint")}
      </span>
      {query === null ? null : (
        <Button
          variant="quiet"
          size="sm"
          className="ce-inbox__clear"
          onClick={() => {
            setValue("");
            onSearch(null);
          }}
        >
          {t("inbox.search.clear")}
        </Button>
      )}
    </form>
  );
}
