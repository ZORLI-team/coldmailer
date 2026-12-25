/**
 * The companies list's search (CR-176), as the inbox's: part of a name or a
 * domain, read on Enter or the button. Emptying the box lists them all again.
 */
import { Button, Field, Icon, Input } from "@ce/ui";
import { useState } from "react";
import { cow } from "./messages.ts";

export function CompanySearch({ onSearch }: { onSearch: (search: string) => void }) {
  const [text, setText] = useState("");
  return (
    <form
      role="search"
      className="ce-companies__search"
      aria-label={cow("companies.search.name")}
      onSubmit={(event) => {
        event.preventDefault();
        onSearch(text.trim());
      }}
    >
      <Field inline label={cow("companies.search.label")}>
        <Input
          type="search"
          value={text}
          autoComplete="off"
          placeholder={cow("companies.search.placeholder")}
          onChange={(event) => {
            setText(event.target.value);
            if (event.target.value === "") onSearch("");
          }}
        />
      </Field>
      <Button type="submit" aria-label={cow("companies.search.submit")}>
        <Icon name="search" />
      </Button>
    </form>
  );
}
