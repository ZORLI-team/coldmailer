/**
 * Adding a sending domain (T-028 step 1): typed in, or one click on the
 * domain of a mailbox that is not a sending domain yet. The API checks it at
 * once, so the table shows its records as soon as it is added.
 */
import { Button, Field, Icon, Input, toast } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { mxw } from "../../components/messages.ts";
import type { DomainChanges } from "../queries.ts";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";

export function AddDomain({
  suggestions,
  add,
}: {
  suggestions: readonly string[];
  add: DomainChanges["add"];
}) {
  const [domain, setDomain] = useState("");
  const submit = (name: string) => {
    add.mutate(
      { body: { domain: name } },
      {
        onSuccess: (answer) => {
          toast(mxw("sendingDomains.added", { domain: answer.domain.domain }));
          setDomain("");
        },
      },
    );
  };
  const onSubmit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (domain.trim() !== "") submit(domain.trim());
  };
  return (
    <section className="ce-app-settings" aria-label={mxw("sendingDomains.add.heading")}>
      <form
        className="ce-app-form"
        aria-label={mxw("sendingDomains.add.heading")}
        onSubmit={onSubmit}
      >
        <Field label={mxw("sendingDomains.add.label")} hint={mxw("sendingDomains.add.hint")}>
          <Input
            value={domain}
            spellCheck={false}
            autoCapitalize="none"
            onChange={(event) => {
              setDomain(event.target.value);
            }}
          />
        </Field>
        <div className="ce-app-form__actions">
          <Button
            busy={add.isPending}
            type="submit"
            variant="primary"
            disabled={add.isPending || domain.trim() === ""}
          >
            <Icon name="add" />
            {add.isPending ? mxw("sendingDomains.add.checking") : mxw("sendingDomains.add.submit")}
          </Button>
          {suggestions.map((name) => (
            <Button
              key={name}
              type="button"
              variant="add"
              disabled={add.isPending}
              onClick={() => {
                submit(name);
              }}
            >
              {mxw("sendingDomains.add.suggestion", { domain: name })}
            </Button>
          ))}
        </div>
      </form>
      <ApiProblem area="sendingDomains" error={add.error} />
    </section>
  );
}
