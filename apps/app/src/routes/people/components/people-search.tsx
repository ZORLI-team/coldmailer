/** The People screen's search (CR-204), as the companies list's: read on Enter or the button; emptying it shows everyone. */
import { Button, Field, Icon, Input } from "@ce/ui";
import { useState } from "react";
import { pew } from "./messages.ts";

export function PeopleSearchBox({
  search,
  onSearch,
}: {
  search: string;
  onSearch: (search: string) => void;
}) {
  const [text, setText] = useState(search);
  return (
    <form
      role="search"
      className="ce-people__search"
      aria-label={pew("people.search.name")}
      onSubmit={(event) => {
        event.preventDefault();
        onSearch(text.trim());
      }}
    >
      <Field inline label={pew("people.search.label")}>
        <Input
          type="search"
          value={text}
          autoComplete="off"
          placeholder={pew("people.search.placeholder")}
          onChange={(event) => {
            setText(event.target.value);
            if (event.target.value === "") onSearch("");
          }}
        />
      </Field>
      <Button type="submit" aria-label={pew("people.search.submit")}>
        <Icon name="search" />
      </Button>
    </form>
  );
}
