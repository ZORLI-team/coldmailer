/**
 * The companies list's search (CR-176): part of a name or a domain. The list
 * follows the typing after a short pause, and at once on Enter.
 */
import { Field, Input } from "@ce/ui";
import { useEffect, useState } from "react";
import { cow } from "./messages.ts";

/** How long typing rests before the list is read again. */
const PAUSE_MS = 300;

export function CompanySearch({ onSearch }: { onSearch: (search: string) => void }) {
  const [text, setText] = useState("");
  const words = text.trim();
  useEffect(() => {
    const timer = setTimeout(() => {
      onSearch(words);
    }, PAUSE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [words, onSearch]);
  return (
    <form
      role="search"
      className="ce-companies__search"
      aria-label={cow("companies.search.name")}
      onSubmit={(event) => {
        event.preventDefault();
        onSearch(words);
      }}
    >
      <Field label={cow("companies.search.label")}>
        <Input
          type="search"
          value={text}
          autoComplete="off"
          placeholder={cow("companies.search.placeholder")}
          onChange={(event) => {
            setText(event.target.value);
          }}
        />
      </Field>
    </form>
  );
}
